export function formatElapsed(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function formatDurationMinutes(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined) return "—";
  const minutes = Math.round(totalSeconds / 60);
  return `${minutes} min`;
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString([], {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatKm(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `${value.toFixed(2)} km`;
}

export function parseOptionalNonNegativeNumber(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : Number.NaN;
}

const EXCEPTION_LABELS: Record<string, string> = {
  MOCK_LOCATION: "Mock location detected",
  POOR_ACCURACY: "Poor GPS accuracy",
  IMPOSSIBLE_SPEED: "Impossible GPS jump",
  GPS_GAP: "GPS signal gap",
  LOW_DISTANCE_FOR_DURATION: "Low distance for lesson duration",
  HIGH_AVERAGE_SPEED: "High average speed",
  MISSING_STUDENT_CHECKIN: "Student check-in missing",
  MISSING_STUDENT_CONFIRMATION: "Student confirmation pending",
  SHORT_LESSON: "Lesson shorter than planned",
  ODOMETER_MISMATCH: "GPS and odometer distance differ",
};

export function exceptionLabel(code: string): string {
  return EXCEPTION_LABELS[code] ?? code.replaceAll("_", " ").toLowerCase();
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function startOfLocalDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}
