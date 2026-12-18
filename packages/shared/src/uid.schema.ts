import { z } from "zod";

export const uuid = z.string().guid();
export type UUID = z.infer<typeof uuid>;