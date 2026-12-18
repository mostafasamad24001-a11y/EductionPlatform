import { describe, it, expect, vi, beforeEach } from "vitest";
import { offeringEnrollmentService } from "./offering-enrollment.service.js";
import { offeringEnrollmentRepository } from "./offering-enrollment.repository.js";
import { academicEnrollmentRepository } from "../academic-enrollments/academic-enrollment.repository.js";
import { institutionMembershipRepository } from "../memberships/institution-membership.repository.js";
import { subjectOfferingRepository } from "../subject-offerings/subject-offering.repository.js";
import {
  OfferingEnrollmentNotFoundError,
  AcademicEnrollmentNotFoundError,
  SubjectOfferingNotFoundError,
  InstitutionMembershipNotFoundError,
  ConflictError,
} from "../../lib/errors/app-errors.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

const actor = createTestActor({ institutionId: "inst-001", actorMembershipId: "membership-001" });

const transactionExecutor = vi.hoisted(() => ({
  insert: vi.fn().mockReturnValue({
    values: vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue([{ id: "audit-00000000-0000-4000-8000-000000000001" }]),
    }),
  }),
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  limit: vi.fn().mockResolvedValue([]),
  update: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnThis(),
  delete: vi.fn().mockReturnThis(),
}));
const mockAttendanceRepository = vi.hoisted(() => ({ existsForOfferingEnrollment: vi.fn() }));
const mockAssignmentSubmissionRepository = vi.hoisted(() => ({ existsForOfferingEnrollment: vi.fn() }));
const mockExistsAttemptsForOfferingEnrollment = vi.hoisted(() => vi.fn());
const mockExistsEntriesForOfferingEnrollment = vi.hoisted(() => vi.fn().mockResolvedValue(false));

vi.mock("../../lib/db/database.js", () => ({
  getDb: () => ({
    ...transactionExecutor,
    transaction: (callback: (tx: object) => unknown) => callback(transactionExecutor),
  }),
}));
vi.mock("../attendance/attendance.repository.js", () => ({ attendanceRepository: mockAttendanceRepository }));
vi.mock("../assignments/assignment-submission.repository.js", () => ({
  assignmentSubmissionRepository: mockAssignmentSubmissionRepository,
}));
vi.mock("../assessments/assessment.repository.js", () => ({
  existsAttemptsForOfferingEnrollment: mockExistsAttemptsForOfferingEnrollment,
}));
vi.mock("../grades/grade-entry.repository.js", () => ({
  existsEntriesForOfferingEnrollment: mockExistsEntriesForOfferingEnrollment,
}));

vi.mock("./offering-enrollment.repository.js", () => ({
  offeringEnrollmentRepository: {
    listForInstitution: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    updateStatus: vi.fn(),
    deleteForInstitution: vi.fn(),
    findByIdForInstitutionLocked: vi.fn(),
    deleteForInstitutionWithExecutor: vi.fn(),
  },
}));

vi.mock("../academic-enrollments/academic-enrollment.repository.js", () => ({
  academicEnrollmentRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

vi.mock("../memberships/institution-membership.repository.js", () => ({
  institutionMembershipRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

vi.mock("../subject-offerings/subject-offering.repository.js", () => ({
  subjectOfferingRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

const mockOeRepo = vi.mocked(offeringEnrollmentRepository);
const mockAeRepo = vi.mocked(academicEnrollmentRepository);
const mockMembershipRepo = vi.mocked(institutionMembershipRepository);
const mockSoRepo = vi.mocked(subjectOfferingRepository);

const INST = "inst-001";
const MEMBERSHIP_ID = "mem-001";
const COHORT_ID = "cohort-001";
const AE_ID = "ae-001";
const SO_ID = "so-001";
const OE_ID = "oe-001";

const mockMembership = { id: MEMBERSHIP_ID, institutionId: INST, status: "active" };
const mockAe = {
  id: AE_ID,
  institutionId: INST,
  institutionMembershipId: MEMBERSHIP_ID,
  academicCohortId: COHORT_ID,
  status: "active" as const,
  createdAt: new Date(),
  updatedAt: new Date(),
};
const mockSo = {
  id: SO_ID,
  institutionId: INST,
  subjectId: "subj-001",
  academicTermId: "term-001",
  academicCohortId: COHORT_ID,
  status: "active" as const,
  createdAt: new Date(),
  updatedAt: new Date(),
};
const mockOe = {
  id: OE_ID,
  institutionId: INST,
  academicEnrollmentId: AE_ID,
  institutionMembershipId: MEMBERSHIP_ID,
  subjectOfferingId: SO_ID,
  status: "active" as const,
  createdAt: new Date(),
  updatedAt: new Date(),
};

beforeEach(() => {
  vi.clearAllMocks();
  mockAttendanceRepository.existsForOfferingEnrollment.mockResolvedValue(false);
  mockAssignmentSubmissionRepository.existsForOfferingEnrollment.mockResolvedValue(false);
});

// â”€â”€â”€ LIST â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("offeringEnrollmentService.listOfferingEnrollments", () => {
  it("delegates to repository with filters", async () => {
    mockOeRepo.listForInstitution.mockResolvedValue([mockOe]);

    const result = await offeringEnrollmentService.listOfferingEnrollments(INST, {
      subjectOfferingId: SO_ID,
    });

    expect(mockOeRepo.listForInstitution).toHaveBeenCalledWith(expect.anything(), INST, { subjectOfferingId: SO_ID });
    expect(result).toEqual([mockOe]);
  });
});

// â”€â”€â”€ GET â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("offeringEnrollmentService.getOfferingEnrollment", () => {
  it("returns enrollment when found", async () => {
    mockOeRepo.findByIdForInstitution.mockResolvedValue(mockOe);

    const result = await offeringEnrollmentService.getOfferingEnrollment(OE_ID, INST);
    expect(result).toEqual(mockOe);
  });

  it("throws OfferingEnrollmentNotFoundError when not found", async () => {
    mockOeRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      offeringEnrollmentService.getOfferingEnrollment("missing", INST),
    ).rejects.toThrow(OfferingEnrollmentNotFoundError);
  });
});

// â”€â”€â”€ CREATE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("offeringEnrollmentService.createOfferingEnrollment", () => {
  it("valid matching cohort create succeeds", async () => {
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockOeRepo.create.mockResolvedValue(mockOe);

    const result = await offeringEnrollmentService.createOfferingEnrollment(
      { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
      INST,
    actor);

    expect(result).toEqual(mockOe);
    expect(mockOeRepo.create).toHaveBeenCalledWith(expect.anything(), {
      institution_id: INST,
      academic_enrollment_id: AE_ID,
      institution_membership_id: MEMBERSHIP_ID,
      subject_offering_id: SO_ID,
      status: "active",
    });
  });

  it("cohort mismatch rejected", async () => {
    const aeOtherCohort = { ...mockAe, academicCohortId: "other-cohort" };
    mockAeRepo.findByIdForInstitution.mockResolvedValue(aeOtherCohort);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);

    await expect(
      offeringEnrollmentService.createOfferingEnrollment(
        { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });

  it("academic enrollment missing", async () => {
    mockAeRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      offeringEnrollmentService.createOfferingEnrollment(
        { academicEnrollmentId: "missing", subjectOfferingId: SO_ID },
        INST,
      actor),
    ).rejects.toThrow(AcademicEnrollmentNotFoundError);
  });

  it("subject offering missing", async () => {
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      offeringEnrollmentService.createOfferingEnrollment(
        { academicEnrollmentId: AE_ID, subjectOfferingId: "missing" },
        INST,
      actor),
    ).rejects.toThrow(SubjectOfferingNotFoundError);
  });

  it("active + completed AE rejected", async () => {
    const completedAe = { ...mockAe, status: "completed" as const };
    mockAeRepo.findByIdForInstitution.mockResolvedValue(completedAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);

    await expect(
      offeringEnrollmentService.createOfferingEnrollment(
        { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });

  it("active + archived offering rejected", async () => {
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue({ ...mockSo, status: "archived" as const });
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);

    await expect(
      offeringEnrollmentService.createOfferingEnrollment(
        { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });

  it("active + suspended membership rejected", async () => {
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "suspended" });

    await expect(
      offeringEnrollmentService.createOfferingEnrollment(
        { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });

  it("active + invited membership rejected", async () => {
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "invited" });

    await expect(
      offeringEnrollmentService.createOfferingEnrollment(
        { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });

  it("active + archived membership rejected", async () => {
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "archived" });

    await expect(
      offeringEnrollmentService.createOfferingEnrollment(
        { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });

  it("historical completed/withdrawn + inactive membership allowed", async () => {
    const archivedMembership = { ...mockMembership, status: "archived" };
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(archivedMembership);
    mockOeRepo.create.mockResolvedValue({ ...mockOe, status: "completed" as const });

    const result = await offeringEnrollmentService.createOfferingEnrollment(
      { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID, status: "completed" },
      INST,
    actor);

    expect(result.status).toBe("completed");
  });

  it("membership derived from AE â€” not from client", async () => {
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockOeRepo.create.mockResolvedValue(mockOe);

    await offeringEnrollmentService.createOfferingEnrollment(
      { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
      INST,
    actor);

    expect(mockMembershipRepo.findByIdForInstitution).toHaveBeenCalledWith(MEMBERSHIP_ID, INST);
  });

  it("missing derived membership â†’ 404", async () => {
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      offeringEnrollmentService.createOfferingEnrollment(
        { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
        INST,
      actor),
    ).rejects.toThrow(InstitutionMembershipNotFoundError);
  });

  it("duplicate 23505 mapped", async () => {
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockOeRepo.create.mockImplementation(() => {
      const error = new Error("duplicate key") as Error & { code: string };
      error.code = "23505";
      throw error;
    });

    await expect(
      offeringEnrollmentService.createOfferingEnrollment(
        { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });
});

// â”€â”€â”€ UPDATE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("offeringEnrollmentService.updateOfferingEnrollment", () => {
  it("activeâ†’withdrawn succeeds", async () => {
    mockOeRepo.findByIdForInstitution.mockResolvedValue(mockOe);
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockOeRepo.updateStatus.mockResolvedValue({ ...mockOe, status: "withdrawn" as const });

    const result = await offeringEnrollmentService.updateOfferingEnrollment(OE_ID, INST, { status: "withdrawn" }, actor);
    expect(result.status).toBe("withdrawn");
  });

  it("withdrawnâ†’active succeeds", async () => {
    const withdrawnOe = { ...mockOe, status: "withdrawn" as const };
    mockOeRepo.findByIdForInstitution.mockResolvedValue(withdrawnOe);
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockOeRepo.updateStatus.mockResolvedValue(mockOe);

    const result = await offeringEnrollmentService.updateOfferingEnrollment(OE_ID, INST, { status: "active" }, actor);
    expect(result.status).toBe("active");
  });

  it("reactivation reloads membership", async () => {
    const withdrawnOe = { ...mockOe, status: "withdrawn" as const };
    mockOeRepo.findByIdForInstitution.mockResolvedValue(withdrawnOe);
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockOeRepo.updateStatus.mockResolvedValue(mockOe);

    await offeringEnrollmentService.updateOfferingEnrollment(OE_ID, INST, { status: "active" }, actor);

    expect(mockMembershipRepo.findByIdForInstitution).toHaveBeenCalledWith(MEMBERSHIP_ID, INST);
  });

  it("reactivation + inactive membership rejects", async () => {
    const withdrawnOe = { ...mockOe, status: "withdrawn" as const };
    mockOeRepo.findByIdForInstitution.mockResolvedValue(withdrawnOe);
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "suspended" });

    await expect(
      offeringEnrollmentService.updateOfferingEnrollment(OE_ID, INST, { status: "active" }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("historical PATCH still validates cohort consistency", async () => {
    const completedOe = { ...mockOe, status: "completed" as const };
    mockOeRepo.findByIdForInstitution.mockResolvedValue(completedOe);
    const aeOtherCohort = { ...mockAe, academicCohortId: "other-cohort" };
    mockAeRepo.findByIdForInstitution.mockResolvedValue(aeOtherCohort);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);

    await expect(
      offeringEnrollmentService.updateOfferingEnrollment(OE_ID, INST, { status: "withdrawn" }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("client cannot mutate academicEnrollmentId", async () => {
    mockOeRepo.findByIdForInstitution.mockResolvedValue(mockOe);
    mockAeRepo.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockOeRepo.updateStatus.mockResolvedValue(mockOe);

    await offeringEnrollmentService.updateOfferingEnrollment(OE_ID, INST, { status: "completed" }, actor);

    expect(mockOeRepo.updateStatus).toHaveBeenCalledWith(expect.anything(), OE_ID, INST, "completed");
  });

  it("throws OfferingEnrollmentNotFoundError when not found", async () => {
    mockOeRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      offeringEnrollmentService.updateOfferingEnrollment("missing", INST, { status: "completed" }, actor),
    ).rejects.toThrow(OfferingEnrollmentNotFoundError);
  });
});

// â”€â”€â”€ DELETE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("offeringEnrollmentService.deleteOfferingEnrollment", () => {
  it("delete succeeds", async () => {
    mockOeRepo.findByIdForInstitutionLocked.mockResolvedValue(mockOe);
    mockOeRepo.deleteForInstitutionWithExecutor.mockResolvedValue(true);
    mockExistsAttemptsForOfferingEnrollment.mockResolvedValue(false);

    await offeringEnrollmentService.deleteOfferingEnrollment(OE_ID, INST, actor);
    expect(mockAssignmentSubmissionRepository.existsForOfferingEnrollment).toHaveBeenCalledWith(
      transactionExecutor,
      INST,
      OE_ID,
    );
    expect(mockOeRepo.deleteForInstitutionWithExecutor).toHaveBeenCalledWith(transactionExecutor, OE_ID, INST);
  });

  it("throws OfferingEnrollmentNotFoundError when not found", async () => {
    mockOeRepo.findByIdForInstitutionLocked.mockResolvedValue(null);

    await expect(
      offeringEnrollmentService.deleteOfferingEnrollment("missing", INST, actor),
    ).rejects.toThrow(OfferingEnrollmentNotFoundError);
  });
});
