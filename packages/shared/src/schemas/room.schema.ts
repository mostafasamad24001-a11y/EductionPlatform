import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional();

export const roomStatusSchema = z.enum(["active", "archived"]);

export const roomSummarySchema = z.object({
  id: z.string().guid(),
  name: z.string(),
  code: z.string().nullable(),
  building: z.string().nullable(),
  floor: z.string().nullable(),
  status: roomStatusSchema,
});

export const roomResponseSchema = roomSummarySchema.extend({
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const roomIdParamsSchema = z.object({ id: z.string().guid() }).strict();

export const listRoomsQuerySchema = z.object({
  q: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  status: roomStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
}).strict();

export const roomListResponseSchema = z.object({
  rooms: z.array(roomResponseSchema),
  limit: z.number().int(),
  offset: z.number().int(),
  hasMore: z.boolean(),
});

export const createRoomRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: optionalText(50),
  building: optionalText(120),
  floor: optionalText(50),
}).strict();

export const updateRoomRequestSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  code: optionalText(50),
  building: optionalText(120),
  floor: optionalText(50),
  status: roomStatusSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "At least one field must be provided",
});

export type RoomStatus = z.infer<typeof roomStatusSchema>;
export type RoomSummary = z.infer<typeof roomSummarySchema>;
export type RoomResponse = z.infer<typeof roomResponseSchema>;
export type ListRoomsQuery = z.infer<typeof listRoomsQuerySchema>;
export type CreateRoomRequest = z.infer<typeof createRoomRequestSchema>;
export type UpdateRoomRequest = z.infer<typeof updateRoomRequestSchema>;
