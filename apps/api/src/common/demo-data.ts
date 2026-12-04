/**
 * Demo data only. These records are fictional and exist so the vertical slice
 * can be reviewed before database wiring and real Bharat discovery data.
 */
export const demoBranches = [
  { id: "branch-demo-1", name: "Demo Branch — Nehru Nagar", city: "Belagavi" },
  { id: "branch-demo-2", name: "Demo Branch — Angol", city: "Belagavi" },
];

export const demoInstructors = [
  { id: "instructor-demo-1", name: "Demo Instructor A", branchId: "branch-demo-1" },
  { id: "instructor-demo-2", name: "Demo Instructor B", branchId: "branch-demo-1" },
];

export const demoStudents = [
  { id: "student-demo-1", name: "Demo Student A", course: "30-day LMV", licenceStage: "LL_ISSUED" },
  { id: "student-demo-2", name: "Demo Student B", course: "15-day LMV", licenceStage: "TEST_BOOKED" },
];

export const demoVehicles = [
  { id: "vehicle-demo-1", label: "Demo Car 01", transmission: "MANUAL", branchId: "branch-demo-1" },
  { id: "vehicle-demo-2", label: "Demo Car 02", transmission: "AUTOMATIC", branchId: "branch-demo-2" },
];

export const demoLessons = [
  {
    id: "lesson-demo-1",
    branchId: "branch-demo-1",
    instructorId: "instructor-demo-1",
    studentId: "student-demo-1",
    vehicleId: "vehicle-demo-1",
    startsAt: "2026-12-04T04:30:00.000Z",
    status: "SCHEDULED",
    plannedKm: 8,
  },
  {
    id: "lesson-demo-2",
    branchId: "branch-demo-1",
    instructorId: "instructor-demo-2",
    studentId: "student-demo-2",
    vehicleId: "vehicle-demo-2",
    startsAt: "2026-12-04T05:30:00.000Z",
    status: "SCHEDULED",
    plannedKm: 8,
  },
];
