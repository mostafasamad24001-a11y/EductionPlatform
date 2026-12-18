import { z } from "zod";

/**
 * Standard API success response shape.
 * Used as the envelope for all successful API responses.
 */
export const apiSuccessResponseSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    success: z.literal(true),
    data: dataSchema,
  });

/**
 * Standard API error response shape.
 * Used as the envelope for all error API responses.
 */
export const apiErrorResponseSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    retryAfter: z.number().int().min(1).optional(),
    requestId: z.string().optional(),
  }),
});

/**
 * Pagination metadata included in list responses.
 */
export const paginationMetaSchema = z.object({
  page: z.number(),
  pageSize: z.number(),
  total: z.number(),
  totalPages: z.number(),
});

/**
 * Standard paginated list response.
 */
export const paginatedResponseSchema = <T extends z.ZodTypeAny>(itemSchema: T) =>
  z.object({
    success: z.literal(true),
    data: z.array(itemSchema),
    pagination: paginationMetaSchema,
  });

export type ApiSuccessResponse<T> = {
  success: true;
  data: T;
};

export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;

export type PaginationMeta = z.infer<typeof paginationMetaSchema>;

export type ApiResult<T> = ApiSuccessResponse<T> | ApiErrorResponse;
