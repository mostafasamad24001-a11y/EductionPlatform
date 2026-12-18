import { z } from "zod";

// ---------------------------------------------------------------------------
// Common
// ---------------------------------------------------------------------------

export const participationStatusSchema = z.enum(["active", "completed", "withdrawn"]);

// ---------------------------------------------------------------------------
// Academic Enrollments — /api/v1/academic-enrollments
// ---------------------------------------------------------------------------

export const createAcademicEnrollmentRequestSchema = z.object({
  institutionMembershipId: z.string().guid(),
  academicCohortId: z.string().guid(),
  status: participationStatusSchema.optional(),
});

export type CreateAcademicEnrollmentRequest = z.infer<typeof createAcademicEnrollmentRequestSchema>;

export const updateAcademicEnrollmentRequestSchema = z.object({
  status: participationStatusSchema,
});

export type UpdateAcademicEnrollmentRequest = z.infer<typeof updateAcademicEnrollmentRequestSchema>;

export const academicEnrollmentResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  institutionMembershipId: z.string().guid(),
  academicCohortId: z.string().guid(),
  status: participationStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type AcademicEnrollmentResponse = z.infer<typeof academicEnrollmentResponseSchema>;

export const academicEnrollmentListResponseSchema = z.object({
  academicEnrollments: z.array(academicEnrollmentResponseSchema),
});

export const listAcademicEnrollmentsQuerySchema = z.object({
  institutionMembershipId: z.string().guid().optional(),
  academicCohortId: z.string().guid().optional(),
  status: participationStatusSchema.optional(),
});

// ---------------------------------------------------------------------------
// Offering Enrollments — /api/v1/offering-enrollments
// ---------------------------------------------------------------------------

export const createOfferingEnrollmentRequestSchema = z.object({
  academicEnrollmentId: z.string().guid(),
  subjectOfferingId: z.string().guid(),
  status: participationStatusSchema.optional(),
});

export type CreateOfferingEnrollmentRequest = z.infer<typeof createOfferingEnrollmentRequestSchema>;

export const updateOfferingEnrollmentRequestSchema = z.object({
  status: participationStatusSchema,
});

export type UpdateOfferingEnrollmentRequest = z.infer<typeof updateOfferingEnrollmentRequestSchema>;

export const offeringEnrollmentResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  academicEnrollmentId: z.string().guid(),
  institutionMembershipId: z.string().guid(),
  subjectOfferingId: z.string().guid(),
  status: participationStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type OfferingEnrollmentResponse = z.infer<typeof offeringEnrollmentResponseSchema>;

export const offeringEnrollmentListResponseSchema = z.object({
  offeringEnrollments: z.array(offeringEnrollmentResponseSchema),
});

export const listOfferingEnrollmentsQuerySchema = z.object({
  institutionMembershipId: z.string().guid().optional(),
  academicEnrollmentId: z.string().guid().optional(),
  subjectOfferingId: z.string().guid().optional(),
  status: participationStatusSchema.optional(),
});

// ---------------------------------------------------------------------------
// Teaching Assignments — /api/v1/teaching-assignments
// ---------------------------------------------------------------------------

export const createTeachingAssignmentRequestSchema = z.object({
  institutionMembershipId: z.string().guid(),
  subjectOfferingId: z.string().guid(),
});

export type CreateTeachingAssignmentRequest = z.infer<typeof createTeachingAssignmentRequestSchema>;

export const teachingAssignmentResponseSchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  institutionMembershipId: z.string().guid(),
  subjectOfferingId: z.string().guid(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type TeachingAssignmentResponse = z.infer<typeof teachingAssignmentResponseSchema>;

export const teachingAssignmentListResponseSchema = z.object({
  teachingAssignments: z.array(teachingAssignmentResponseSchema),
});

export const listTeachingAssignmentsQuerySchema = z.object({
  institutionMembershipId: z.string().guid().optional(),
  subjectOfferingId: z.string().guid().optional(),
});
