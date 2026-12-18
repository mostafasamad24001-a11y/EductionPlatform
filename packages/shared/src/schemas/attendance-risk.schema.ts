import { z } from "zod";

/** Canonical public risk states shared by attendance and report read models. */
export const attendanceRiskStateSchema = z.enum(["not_evaluable", "safe", "at_risk"]);
export type AttendanceRiskState = z.infer<typeof attendanceRiskStateSchema>;
