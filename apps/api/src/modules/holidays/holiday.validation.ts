import { z } from "zod";

/** Holiday category — source-backed closed set. */
export const HolidayCategory = z.enum([
  "institution_closure",
  "academic_break",
  "instructional_exception",
]);

export type HolidayCategory = z.infer<typeof HolidayCategory>;
export const holidayCivilDateSchema = z.string().date();

/** Bounded half-open range used for holiday list reads: [from, to). */
export const holidayRangeQuerySchema = z
  .object({
    from: holidayCivilDateSchema,
    to: holidayCivilDateSchema,
  })
  .strict()
  .superRefine((range, ctx) => {
    if (range.from >= range.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: "to must be after from",
      });
      return;
    }
    const from = new Date(`${range.from}T00:00:00.000Z`).getTime();
    const to = new Date(`${range.to}T00:00:00.000Z`).getTime();
    if ((to - from) / 86_400_000 > 366) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: "Date range must not exceed 366 calendar days",
      });
    }
  });

/** Create Holiday request — DATE-only, inclusive-inclusive end-date. */
export const createHolidayRequestSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(255),
  description: z.string().trim().max(4000).nullable().optional(),
  category: HolidayCategory.default("institution_closure"),
  start_date: holidayCivilDateSchema,
  end_date: holidayCivilDateSchema,
  academic_year_id: z.string().guid().nullable().optional(),
  term_id: z.string().guid().nullable().optional(),
})
  .strict()
  .superRefine((holiday, ctx) => {
    if (holiday.start_date > holiday.end_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end_date"],
        message: "end_date must be on or after start_date",
      });
    }
    if (holiday.term_id && !holiday.academic_year_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["academic_year_id"],
        message: "term_id requires academic_year_id",
      });
    }
  });

/** Update Holiday request — partial fields. */
export const updateHolidayRequestSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(255).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  category: HolidayCategory.optional(),
  start_date: holidayCivilDateSchema.optional(),
  end_date: holidayCivilDateSchema.optional(),
  academic_year_id: z.string().guid().nullable().optional(),
  term_id: z.string().guid().nullable().optional(),
}).strict().superRefine((holiday, ctx) => {
  if (holiday.start_date && holiday.end_date && holiday.start_date > holiday.end_date) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["end_date"],
      message: "end_date must be on or after start_date",
    });
  }
});

/** Holiday response — canonical wire contract. */
export const holidayResponseSchema = z.object({
  id: z.string().guid(),
  institution_id: z.string().guid(),
  name: z.string(),
  description: z.string().nullable(),
  category: HolidayCategory,
  start_date: z.string().date(),
  end_date: z.string().date(),
  academic_year_id: z.string().guid().nullable(),
  term_id: z.string().guid().nullable(),
  created_by_membership_id: z.string().guid().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export type HolidayResponse = z.infer<typeof holidayResponseSchema>;
export type CreateHolidayRequest = z.infer<typeof createHolidayRequestSchema>;
export type UpdateHolidayRequest = z.infer<typeof updateHolidayRequestSchema>;