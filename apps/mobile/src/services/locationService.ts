import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import type { GpsPointInput } from "@mds/shared";
import { offlineQueue } from "./offlineQueue";

export const LESSON_LOCATION_TASK = "mds-lesson-location-task";

export interface LocationService {
  requestPermissions(): Promise<boolean>;
  startLessonTracking(sessionId: string, onPoint: (point: GpsPointInput) => void): Promise<void>;
  stopLessonTracking(): Promise<void>;
}

let activeSessionId: string | undefined;
let nextSeq = 0;

function toGpsPoint(location: Location.LocationObject): GpsPointInput {
  const point: GpsPointInput = {
    seq: nextSeq,
    timestamp: new Date(location.timestamp).toISOString(),
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
  };
  nextSeq += 1;
  if (location.coords.accuracy != null) point.accuracyMeters = location.coords.accuracy;
  if (location.coords.speed != null && location.coords.speed >= 0) point.speedMps = location.coords.speed;
  if (location.coords.heading != null && location.coords.heading >= 0) point.headingDegrees = location.coords.heading;
  if (location.mocked != null) point.isMock = location.mocked;
  return point;
}

TaskManager.defineTask(LESSON_LOCATION_TASK, async ({ data, error }) => {
  if (error || !activeSessionId) return;
  const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations ?? [];
  for (const location of locations) {
    await offlineQueue.enqueue(activeSessionId, toGpsPoint(location));
  }
});

/**
 * Expo implementation of lesson-only GPS. Keep this behind LocationService so
 * a native Kotlin foreground-service module can replace it if OEM reliability
 * testing shows Expo background updates are not sufficient.
 */
export class ExpoLessonLocationService implements LocationService {
  private subscription: Location.LocationSubscription | undefined;

  async requestPermissions(): Promise<boolean> {
    const foreground = await Location.requestForegroundPermissionsAsync();
    if (foreground.status !== "granted") return false;
    const background = await Location.requestBackgroundPermissionsAsync();
    return background.status === "granted";
  }

  async startLessonTracking(
    sessionId: string,
    onPoint: (point: GpsPointInput) => void,
  ): Promise<void> {
    activeSessionId = sessionId;
    nextSeq = 0;

    this.subscription = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: 5000,
        distanceInterval: 10,
      },
      (location) => {
        const point = toGpsPoint(location);
        void offlineQueue.enqueue(sessionId, point);
        onPoint(point);
      },
    );

    await Location.startLocationUpdatesAsync(LESSON_LOCATION_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: 5000,
      distanceInterval: 10,
      activityType: Location.ActivityType.AutomotiveNavigation,
      pausesUpdatesAutomatically: true,
      foregroundService: {
        notificationTitle: "Lesson tracking is on",
        notificationBody: "MDS is recording this active lesson only.",
      },
    });
  }

  async stopLessonTracking(): Promise<void> {
    this.subscription?.remove();
    this.subscription = undefined;
    const started = await Location.hasStartedLocationUpdatesAsync(LESSON_LOCATION_TASK);
    if (started) await Location.stopLocationUpdatesAsync(LESSON_LOCATION_TASK);
    activeSessionId = undefined;
  }
}

export const locationService = new ExpoLessonLocationService();
