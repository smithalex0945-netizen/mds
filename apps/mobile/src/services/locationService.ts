import * as Battery from "expo-battery";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { chooseSamplingProfile, type SamplingProfile } from "../lib/sampling";
import { offlineQueue, type QueuedGpsPoint, type RawGpsPoint } from "./offlineQueue";

export const LESSON_LOCATION_TASK = "mds-lesson-location-task";

export type LessonPointListener = (point: QueuedGpsPoint) => void;

export interface LocationPermissionState {
  foregroundGranted: boolean;
  backgroundGranted: boolean;
  granted: boolean;
  canAskAgain: boolean;
}

export interface LocationService {
  getPermissionState(): Promise<LocationPermissionState>;
  requestPermissions(): Promise<LocationPermissionState>;
  startLessonTracking(sessionId: string, onPoint: LessonPointListener): Promise<void>;
  pauseLessonTracking(): Promise<void>;
  resumeLessonTracking(onPoint: LessonPointListener): Promise<void>;
  stopLessonTracking(): Promise<void>;
  isTracking(): Promise<boolean>;
  getSamplingProfile(): SamplingProfile;
}

const listeners = new Set<LessonPointListener>();
let currentProfile = chooseSamplingProfile({ speedMps: 2 });
let lastProfileChangeAt = 0;
let stationarySinceMs: number | undefined;
let adjustingProfile = false;
let cachedPowerState: Battery.PowerState | undefined;
let cachedPowerStateAt = 0;

function locationOptions(profile: SamplingProfile): Location.LocationTaskOptions {
  return {
    accuracy: profile.accuracy === "high" ? Location.Accuracy.High : Location.Accuracy.Balanced,
    timeInterval: profile.timeIntervalMs,
    distanceInterval: profile.distanceIntervalMeters,
    deferredUpdatesInterval: profile.timeIntervalMs,
    deferredUpdatesDistance: profile.distanceIntervalMeters,
    activityType: Location.ActivityType.AutomotiveNavigation,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "Lesson tracking is on",
      notificationBody: "MDS is recording this active lesson only.",
      notificationColor: "#2563eb",
    },
  };
}

async function getPowerState(): Promise<Battery.PowerState | undefined> {
  if (cachedPowerState && Date.now() - cachedPowerStateAt < 60_000) return cachedPowerState;
  try {
    cachedPowerState = await Battery.getPowerStateAsync();
    cachedPowerStateAt = Date.now();
    return cachedPowerState;
  } catch {
    return undefined;
  }
}

function toRawPoint(location: Location.LocationObject, powerState?: Battery.PowerState): RawGpsPoint {
  const point: RawGpsPoint = {
    timestamp: new Date(location.timestamp).toISOString(),
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
  };
  if (location.coords.accuracy != null) point.accuracyMeters = location.coords.accuracy;
  if (location.coords.speed != null && location.coords.speed >= 0) point.speedMps = location.coords.speed;
  if (location.coords.heading != null && location.coords.heading >= 0) point.headingDegrees = location.coords.heading;
  if (location.mocked != null) point.isMock = location.mocked;
  if (powerState && powerState.batteryLevel >= 0) point.batteryLevel = powerState.batteryLevel;
  return point;
}

async function applySamplingProfile(profile: SamplingProfile): Promise<void> {
  if (profile.key === currentProfile.key || adjustingProfile) return;
  if (Date.now() - lastProfileChangeAt < 30_000) return;
  adjustingProfile = true;
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(LESSON_LOCATION_TASK);
    if (!started) {
      currentProfile = profile;
      return;
    }
    await Location.stopLocationUpdatesAsync(LESSON_LOCATION_TASK);
    await Location.startLocationUpdatesAsync(LESSON_LOCATION_TASK, locationOptions(profile));
    currentProfile = profile;
    lastProfileChangeAt = Date.now();
  } catch {
    // Keep the previous profile if the OS rejects a restart mid-lesson.
  } finally {
    adjustingProfile = false;
  }
}

async function handleLocations(locations: Location.LocationObject[]): Promise<void> {
  const active = await offlineQueue.getActiveSession();
  if (!active || active.phase !== "tracking") return;

  const powerState = await getPowerState();
  let latest: Location.LocationObject | undefined;
  for (const location of locations) {
    latest = location;
    try {
      const { point, inserted } = await offlineQueue.enqueue(active.session.id, toRawPoint(location, powerState));
      if (inserted) {
        for (const listener of listeners) listener(point);
      }
    } catch {
      // A late OS batch after the lesson ended should not crash the task.
    }
  }

  if (!latest) return;
  const speed = latest.coords.speed ?? 0;
  if (speed <= 0.5) {
    stationarySinceMs = stationarySinceMs ?? latest.timestamp;
  } else {
    stationarySinceMs = undefined;
  }
  const profile = chooseSamplingProfile({
    speedMps: speed,
    batteryLevel: powerState?.batteryLevel,
    charging:
      powerState?.batteryState === Battery.BatteryState.CHARGING || powerState?.batteryState === Battery.BatteryState.FULL,
    lowPowerMode: powerState?.lowPowerMode,
    stationarySeconds: stationarySinceMs ? Math.max(0, (latest.timestamp - stationarySinceMs) / 1000) : 0,
  });
  await applySamplingProfile(profile);
}

TaskManager.defineTask(LESSON_LOCATION_TASK, async ({ data, error }) => {
  if (error) return;
  const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations ?? [];
  await handleLocations(locations);
});

/**
 * Expo implementation of lesson-only GPS. Keep this behind LocationService so
 * a native Kotlin foreground-service module can replace it if OEM reliability
 * testing shows Expo background updates are not sufficient. The background
 * task reads the active session from SQLite, so points keep queueing even if
 * the app process is killed and restarted by the OS.
 */
export class ExpoLessonLocationService implements LocationService {
  async getPermissionState(): Promise<LocationPermissionState> {
    const [foreground, background] = await Promise.all([
      Location.getForegroundPermissionsAsync(),
      Location.getBackgroundPermissionsAsync(),
    ]);
    return {
      foregroundGranted: foreground.status === "granted",
      backgroundGranted: background.status === "granted",
      granted: foreground.status === "granted" && background.status === "granted",
      canAskAgain: foreground.canAskAgain || background.canAskAgain,
    };
  }

  async requestPermissions(): Promise<LocationPermissionState> {
    const foreground = await Location.requestForegroundPermissionsAsync();
    if (foreground.status !== "granted") return this.getPermissionState();
    await Location.requestBackgroundPermissionsAsync();
    return this.getPermissionState();
  }

  async startLessonTracking(sessionId: string, onPoint: LessonPointListener): Promise<void> {
    const servicesEnabled = await Location.hasServicesEnabledAsync();
    if (!servicesEnabled) {
      throw new Error("Phone location services are off. Turn on GPS/location, then resume tracking.");
    }
    const active = await offlineQueue.getActiveSession();
    if (!active || active.session.id !== sessionId) {
      throw new Error("Cannot start GPS tracking without an active lesson session");
    }
    listeners.add(onPoint);
    const started = await Location.hasStartedLocationUpdatesAsync(LESSON_LOCATION_TASK);
    if (started) return;
    currentProfile = chooseSamplingProfile({ speedMps: 2 });
    lastProfileChangeAt = Date.now();
    stationarySinceMs = undefined;
    await Location.startLocationUpdatesAsync(LESSON_LOCATION_TASK, locationOptions(currentProfile));
  }

  async pauseLessonTracking(): Promise<void> {
    const started = await Location.hasStartedLocationUpdatesAsync(LESSON_LOCATION_TASK);
    if (started) await Location.stopLocationUpdatesAsync(LESSON_LOCATION_TASK);
  }

  async resumeLessonTracking(onPoint: LessonPointListener): Promise<void> {
    const active = await offlineQueue.getActiveSession();
    if (!active) throw new Error("Cannot resume GPS tracking without an active lesson session");
    await this.startLessonTracking(active.session.id, onPoint);
  }

  async stopLessonTracking(): Promise<void> {
    listeners.clear();
    const started = await Location.hasStartedLocationUpdatesAsync(LESSON_LOCATION_TASK);
    if (started) await Location.stopLocationUpdatesAsync(LESSON_LOCATION_TASK);
  }

  async isTracking(): Promise<boolean> {
    return Location.hasStartedLocationUpdatesAsync(LESSON_LOCATION_TASK);
  }

  getSamplingProfile(): SamplingProfile {
    return currentProfile;
  }
}

export const locationService = new ExpoLessonLocationService();
