/** Demo data only — fictional records for UI review. */
export const stats = [
  { label: "Live lessons", value: "3", detail: "Demo branch" },
  { label: "Lessons today", value: "18", detail: "Demo schedule" },
  { label: "Avg. trust score", value: "94", detail: "Demo sessions" },
  { label: "Open exceptions", value: "2", detail: "Needs review" },
];

export const liveLessons = [
  {
    id: "session-demo-1",
    student: "Demo Student A",
    instructor: "Demo Instructor A",
    vehicle: "Demo Car 01",
    elapsed: "32 min",
    distanceKm: 4.6,
    trustScore: 96,
    freshness: "Updated 12 sec ago",
  },
  {
    id: "session-demo-2",
    student: "Demo Student B",
    instructor: "Demo Instructor B",
    vehicle: "Demo Car 02",
    elapsed: "18 min",
    distanceKm: 2.1,
    trustScore: 88,
    freshness: "Updated 28 sec ago",
  },
];

export const schedule = [
  { time: "10:00", student: "Demo Student A", instructor: "Demo Instructor A", vehicle: "Demo Car 01", status: "Live" },
  { time: "11:00", student: "Demo Student B", instructor: "Demo Instructor B", vehicle: "Demo Car 02", status: "Scheduled" },
  { time: "12:00", student: "Demo Student C", instructor: "Demo Instructor A", vehicle: "Demo Car 01", status: "Scheduled" },
];

export const students = [
  { name: "Demo Student A", course: "30-day LMV", progress: "18/30 lessons", stage: "LL issued" },
  { name: "Demo Student B", course: "15-day LMV", progress: "11/15 lessons", stage: "Test booked" },
  { name: "Demo Student C", course: "30-day LMV", progress: "6/30 lessons", stage: "LL applied" },
];

export const exceptions = [
  { code: "GPS_GAP", session: "session-demo-2", detail: "Signal gap of 4 minutes in demo data", severity: "Medium" },
  { code: "MISSING_STUDENT_CONFIRMATION", session: "session-demo-3", detail: "Student confirmation pending in demo data", severity: "Low" },
];
