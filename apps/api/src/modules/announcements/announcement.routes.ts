import type { FastifyInstance } from "fastify";
import { announcementManagementRoutes } from "./announcement-management.routes.js";
import { announcementReaderRoutes } from "./announcement-reader.routes.js";

export async function announcementRoutes(app: FastifyInstance) {
  await app.register(announcementManagementRoutes);
  await app.register(announcementReaderRoutes);
}
