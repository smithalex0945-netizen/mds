/** Demo data only — fictional lessons for instructor-app review. */
export interface DemoLesson {
  id: string;
  student: string;
  vehicle: string;
  startsAt: string;
  plannedKm: number;
  checkInCode: string;
}

export const demoLessons: DemoLesson[] = [
  {
    id: "lesson-demo-1",
    student: "Demo Student A",
    vehicle: "Demo Car 01",
    startsAt: "10:00 AM",
    plannedKm: 8,
    checkInCode: "4821",
  },
  {
    id: "lesson-demo-2",
    student: "Demo Student B",
    vehicle: "Demo Car 02",
    startsAt: "11:00 AM",
    plannedKm: 8,
    checkInCode: "7319",
  },
];

export const skillOptions = [
  "Vehicle control",
  "Traffic rules",
  "Parking",
  "H-reverse",
  "Gradient start",
  "Defensive driving",
  "Test-track practice",
];
