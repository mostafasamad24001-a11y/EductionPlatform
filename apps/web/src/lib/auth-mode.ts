/** Whether this build uses the local Fastify identity provider. */
export const isLocalAuthMode: boolean =
  (import.meta.env["VITE_AUTH_MODE"] ?? "").trim() === "local";
