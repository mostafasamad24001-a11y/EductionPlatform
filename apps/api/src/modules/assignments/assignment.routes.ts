import type { FastifyInstance } from "fastify";
import { assignmentDiscoveryRoutes } from "./assignment-discovery.routes.js";
import { assignmentManagementRoutes } from "./assignment-management.routes.js";
import { assignmentStudentRoutes } from "./assignment-student.routes.js";
// Assignment file attachments are intentionally not exposed until the project
// has a backed storage adapter and active database contract for them.

export async function assignmentRoutes(app: FastifyInstance) {
  await app.register(assignmentDiscoveryRoutes);
  await app.register(assignmentManagementRoutes);
  await app.register(assignmentStudentRoutes);
}