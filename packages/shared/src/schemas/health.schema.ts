import { z } from "zod";

/**
 * Health check response schema.
 * Used to validate the shape of GET /api/v1/health responses.
 */
export const healthCheckResponseSchema = z.object({
  status: z.literal("ok"),
  timestamp: z.string().datetime(),
  version: z.string(),
});

export type HealthCheckResponse = z.infer<typeof healthCheckResponseSchema>;
