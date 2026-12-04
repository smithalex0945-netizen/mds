import type { FastifyInstance } from "fastify";
import {
  demoBranches,
  demoInstructors,
  demoLessons,
  demoStudents,
  demoVehicles,
} from "../common/demo-data";

export function registerCatalogRoutes(app: FastifyInstance): void {
  app.get("/branches", async () => ({ demo: true, data: demoBranches }));
  app.get("/instructors", async () => ({ demo: true, data: demoInstructors }));
  app.get("/students", async () => ({ demo: true, data: demoStudents }));
  app.get("/vehicles", async () => ({ demo: true, data: demoVehicles }));
  app.get("/lessons", async () => ({ demo: true, data: demoLessons }));
}
