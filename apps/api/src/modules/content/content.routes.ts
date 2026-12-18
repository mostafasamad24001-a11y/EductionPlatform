import type { FastifyInstance } from "fastify";
import { resolveStorageProviderType } from "@education-template/database";
import { contentManagementRoutes } from "./content-management.routes.js";
import { contentStudentRoutes } from "./content-student.routes.js";
import { registerLocalDevStorageRoutes } from "./local-dev-storage.routes.js";

export async function contentRoutes(app: FastifyInstance) {
  await app.register(contentManagementRoutes);
  await app.register(contentStudentRoutes);

  // Redeemable local storage endpoints exist only when the *configured*
  // provider is local. Resolution goes through the same factory the provider
  // itself uses, so a production deployment can never expose them by
  // accident: outside production the provider defaults to supabase.
  const nodeEnv = process.env["NODE_ENV"];
  const mode =
    nodeEnv === "production" ? "production" : nodeEnv === "test" ? "test" : "development";
  if (resolveStorageProviderType(process.env, mode) === "local") {
    await app.register(registerLocalDevStorageRoutes);
  }
}
