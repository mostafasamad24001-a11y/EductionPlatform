import type { FastifyInstance } from "fastify";
import { supportRequesterRoutes } from "./support-requester.routes.js";
import { supportStaffRoutes } from "./support-staff.routes.js";

/**
 * Support V2 module entry (Phase 8, Prompt 7).
 *
 * One domain, two surfaces: the requester experience (own cases only) and the
 * institutional support-staff workspace (`support.cases.manage`). There is no
 * platform-level support surface — Platform Admin never reaches these routes.
 */
export async function supportRoutes(app: FastifyInstance) {
  await app.register(supportRequesterRoutes);
  await app.register(supportStaffRoutes);
}
