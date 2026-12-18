import { describe, it, expect, vi, beforeEach } from "vitest";
import { academicEnrollmentService } from "./academic-enrollment.service.js";
import { academicEnrollmentRepository } from "./academic-enrollment.repository.js";
import { academicCohortRepository } from "../academic-cohorts/academic-cohort.repository.js";
import { institutionMembershipRepository } from "../memberships/institution-membership.repository.js";
import {
  AcademicEnrollmentNotFoundError,
  InstitutionMembershipNotFoundError,
  AcademicCohortNotFoundError,
  ConflictError,
} from "../../lib/errors/app-errors.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

const actor = createTestActor({ institutionId: "inst-001", actorMembershipId: "membership-001" });

vi.mock("../../lib/db/database.js", () => {
  const makeExecutor = () => ({
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([{ id: "audit-00000000-0000-4000-8000-000000000001" }]),
      }),
    }),
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue([]),
    orderBy: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
  });
  const executor = makeExecutor();
  return {
    getDb: vi.fn(() => ({
      ...executor,
      transaction: vi.fn(async (cb) => cb(makeExecutor())),
    })),
    closeDb: vi.fn(async () => undefined),
  };
});

vi.mock("./academic-enrollment.repository.js", () => ({
  academicEnrollmentRepository: {
    listForInstitution: vi.fn(),
    findByIdForInstitution: vi.fn(),
    findActiveForMembershipAndAcademicYear: vi.fn(),
    create: vi.fn(),
    updateStatus: vi.fn(),
    deleteForInstitution: vi.fn(),
  },
}));

vi.mock("../academic-cohorts/academic-cohort.repository.js", () => ({
  academicCohortRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

vi.mock("../memberships/institution-membership.repository.js", () => ({
  institutionMembershipRepository: (() => {
    const findByIdForInstitution = vi.fn();
    return {
      findByIdForInstitution,
      findByIdForInstitutionForUpdate: vi.fn((_db, id, institutionId) =>
        findByIdForInstitution(id, institutionId),
      ),
    };
  })(),
}));

const mockEnrollmentRepo = vi.mocked(academicEnrollmentRepository);
const mockCohortRepo = vi.mocked(academicCohortRepository);
const mockMembershipRepo = vi.mocked(institutionMembershipRepository);

const INST = "inst-001";
const MEMBERSHIP_ID = "mem-001";
const COHORT_ID = "cohort-001";
const YEAR_ID = "year-001";
const AE_ID = "ae-001";

const mockMembership = { id: MEMBERSHIP_ID, institutionId: INST, status: "active" };
const mockCohort = { id: COHORT_ID, institutionId: INST, academicYearId: YEAR_ID, status: "active" } as never;
const mockEnrollment = {
  id: AE_ID,
  institutionId: INST,
  institutionMembershipId: MEMBERSHIP_ID,
  academicCohortId: COHORT_ID,
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

beforeEach(() => {
  vi.clearAllMocks();
});

// â”€â”€â”€ LIST â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("academicEnrollmentService.listAcademicEnrollments", () => {
  it("delegates to repository with filters", async () => {
    mockEnrollmentRepo.listForInstitution.mockResolvedValue([mockEnrollment]);

    const result = await academicEnrollmentService.listAcademicEnrollments(INST, {
      status: "active",
    });

    expect(mockEnrollmentRepo.listForInstitution).toHaveBeenCalledWith(expect.anything(), INST, { status: "active" });
    expect(result).toEqual([mockEnrollment]);
  });
});

// â”€â”€â”€ GET â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("academicEnrollmentService.getAcademicEnrollment", () => {
  it("returns enrollment when found", async () => {
    mockEnrollmentRepo.findByIdForInstitution.mockResolvedValue(mockEnrollment);

    const result = await academicEnrollmentService.getAcademicEnrollment(AE_ID, INST);
    expect(result).toEqual(mockEnrollment);
  });

  it("throws AcademicEnrollmentNotFoundError when not found", async () => {
    mockEnrollmentRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicEnrollmentService.getAcademicEnrollment("missing", INST),
    ).rejects.toThrow(AcademicEnrollmentNotFoundError);
  });
});

// â”€â”€â”€ CREATE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("academicEnrollmentService.createAcademicEnrollment", () => {
  it("valid active create succeeds", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockEnrollmentRepo.findActiveForMembershipAndAcademicYear.mockResolvedValue(null);
    mockEnrollmentRepo.create.mockResolvedValue(mockEnrollment);

    const result = await academicEnrollmentService.createAcademicEnrollment(
      { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
      INST,
    actor);

    expect(result).toEqual(mockEnrollment);
    expect(mockEnrollmentRepo.create).toHaveBeenCalledWith(expect.anything(), {
      institution_id: INST,
      institution_membership_id: MEMBERSHIP_ID,
      academic_cohort_id: COHORT_ID,
      status: "active",
    });
  });

  it("completed historical create succeeds without active-year check", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    const completedEnrollment = { ...mockEnrollment, status: "completed" as const };
    mockEnrollmentRepo.create.mockResolvedValue(completedEnrollment);

    const result = await academicEnrollmentService.createAcademicEnrollment(
      { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID, status: "completed" },
      INST,
    actor);

    expect(result.status).toBe("completed");
    expect(mockEnrollmentRepo.findActiveForMembershipAndAcademicYear).not.toHaveBeenCalled();
  });

  it("withdrawn historical create with archived cohort succeeds", async () => {
    const archivedMembership = { ...mockMembership, status: "archived" };
    const archivedCohort = { id: COHORT_ID, institutionId: INST, academicYearId: YEAR_ID, status: "archived" } as never;
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(archivedMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(archivedCohort);
    const withdrawnEnrollment = { ...mockEnrollment, status: "withdrawn" as const };
    mockEnrollmentRepo.create.mockResolvedValue(withdrawnEnrollment);

    const result = await academicEnrollmentService.createAcademicEnrollment(
      { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID, status: "withdrawn" },
      INST,
    actor);

    expect(result.status).toBe("withdrawn");
  });

  it("throws InstitutionMembershipNotFoundError when membership missing", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicEnrollmentService.createAcademicEnrollment(
        { institutionMembershipId: "missing", academicCohortId: COHORT_ID },
        INST,
      actor),
    ).rejects.toThrow(InstitutionMembershipNotFoundError);
  });

  it("throws AcademicCohortNotFoundError when cohort missing", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicEnrollmentService.createAcademicEnrollment(
        { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: "missing" },
        INST,
      actor),
    ).rejects.toThrow(AcademicCohortNotFoundError);
  });

  it("suspended membership rejected for active", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "suspended" });
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);

    await expect(
      academicEnrollmentService.createAcademicEnrollment(
        { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });

  it("invited membership rejected for active", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "invited" });
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);

    await expect(
      academicEnrollmentService.createAcademicEnrollment(
        { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });

  it("archived cohort rejected for active", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue({ id: COHORT_ID, institutionId: INST, academicYearId: YEAR_ID, status: "archived" } as never);

    await expect(
      academicEnrollmentService.createAcademicEnrollment(
        { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });

  it("active-year conflict same membership/year/different cohort", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockEnrollmentRepo.findActiveForMembershipAndAcademicYear.mockResolvedValue({ ...mockEnrollment, academicCohortId: "other-cohort" } as never);

    await expect(
      academicEnrollmentService.createAcademicEnrollment(
        { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });

  it("existing completed enrollment does not conflict", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockEnrollmentRepo.findActiveForMembershipAndAcademicYear.mockResolvedValue(null);
    mockEnrollmentRepo.create.mockResolvedValue({ ...mockEnrollment, status: "completed" as const });

    const result = await academicEnrollmentService.createAcademicEnrollment(
      { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID, status: "completed" },
      INST,
    actor);

    expect(result.status).toBe("completed");
  });

  it("23505 mapped to 409", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockEnrollmentRepo.findActiveForMembershipAndAcademicYear.mockResolvedValue(null);
    mockEnrollmentRepo.create.mockImplementation(() => {
      const error = new Error("duplicate key") as Error & { code: string };
      error.code = "23505";
      throw error;
    });

    await expect(
      academicEnrollmentService.createAcademicEnrollment(
        { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
        INST,
      actor),
    ).rejects.toThrow(ConflictError);
  });
});

// â”€â”€â”€ UPDATE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("academicEnrollmentService.updateAcademicEnrollment", () => {
  it("activeâ†’completed succeeds without active-parent check", async () => {
    mockEnrollmentRepo.findByIdForInstitution.mockResolvedValue(mockEnrollment);
    mockEnrollmentRepo.updateStatus.mockResolvedValue({ ...mockEnrollment, status: "completed" as const });

    const result = await academicEnrollmentService.updateAcademicEnrollment(AE_ID, INST, { status: "completed" }, actor);
    expect(result.status).toBe("completed");
  });

  it("activeâ†’withdrawn succeeds", async () => {
    mockEnrollmentRepo.findByIdForInstitution.mockResolvedValue(mockEnrollment);
    mockEnrollmentRepo.updateStatus.mockResolvedValue({ ...mockEnrollment, status: "withdrawn" as const });

    const result = await academicEnrollmentService.updateAcademicEnrollment(AE_ID, INST, { status: "withdrawn" }, actor);
    expect(result.status).toBe("withdrawn");
  });

  it("completedâ†’active succeeds when parents valid", async () => {
    const completedEnrollment = { ...mockEnrollment, status: "completed" as const };
    mockEnrollmentRepo.findByIdForInstitution.mockResolvedValue(completedEnrollment);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockEnrollmentRepo.findActiveForMembershipAndAcademicYear.mockResolvedValue(null);
    mockEnrollmentRepo.updateStatus.mockResolvedValue(mockEnrollment);

    const result = await academicEnrollmentService.updateAcademicEnrollment(AE_ID, INST, { status: "active" }, actor);
    expect(result.status).toBe("active");
  });

  it("completedâ†’active conflict when another active exists", async () => {
    const completedEnrollment = { ...mockEnrollment, status: "completed" as const };
    mockEnrollmentRepo.findByIdForInstitution.mockResolvedValue(completedEnrollment);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockEnrollmentRepo.findActiveForMembershipAndAcademicYear.mockResolvedValue({ ...mockEnrollment, id: "other" } as never);

    await expect(
      academicEnrollmentService.updateAcademicEnrollment(AE_ID, INST, { status: "active" }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("withdrawnâ†’active with archived cohort rejects", async () => {
    const withdrawnEnrollment = { ...mockEnrollment, status: "withdrawn" as const };
    mockEnrollmentRepo.findByIdForInstitution.mockResolvedValue(withdrawnEnrollment);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue({ id: COHORT_ID, institutionId: INST, academicYearId: YEAR_ID, status: "archived" } as never);

    await expect(
      academicEnrollmentService.updateAcademicEnrollment(AE_ID, INST, { status: "active" }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("throws AcademicEnrollmentNotFoundError when not found", async () => {
    mockEnrollmentRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicEnrollmentService.updateAcademicEnrollment("missing", INST, { status: "completed" }, actor),
    ).rejects.toThrow(AcademicEnrollmentNotFoundError);
  });

  it("PATCH conflict lookup excludes self", async () => {
    mockEnrollmentRepo.findByIdForInstitution.mockResolvedValue(mockEnrollment);
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockEnrollmentRepo.findActiveForMembershipAndAcademicYear.mockResolvedValue(null);
    mockEnrollmentRepo.updateStatus.mockResolvedValue(mockEnrollment);

    await academicEnrollmentService.updateAcademicEnrollment(AE_ID, INST, { status: "active" }, actor);

    expect(mockEnrollmentRepo.findActiveForMembershipAndAcademicYear).toHaveBeenCalledWith(expect.anything(), INST,
      MEMBERSHIP_ID,
      YEAR_ID,
      AE_ID,
    );
  });

  it("academicCohortId cannot be mutated", async () => {
    mockEnrollmentRepo.findByIdForInstitution.mockResolvedValue(mockEnrollment);
    mockEnrollmentRepo.updateStatus.mockResolvedValue(mockEnrollment);

    await academicEnrollmentService.updateAcademicEnrollment(AE_ID, INST, { status: "completed" }, actor);

    expect(mockEnrollmentRepo.updateStatus).toHaveBeenCalledWith(expect.anything(), AE_ID, INST, "completed");
  });

  it("institutionMembershipId cannot be mutated", async () => {
    mockEnrollmentRepo.findByIdForInstitution.mockResolvedValue(mockEnrollment);
    mockEnrollmentRepo.updateStatus.mockResolvedValue(mockEnrollment);

    await academicEnrollmentService.updateAcademicEnrollment(AE_ID, INST, { status: "completed" }, actor);

    expect(mockEnrollmentRepo.updateStatus).toHaveBeenCalledWith(expect.anything(), AE_ID, INST, "completed");
  });
});

// â”€â”€â”€ DELETE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe("academicEnrollmentService.deleteAcademicEnrollment", () => {
  it("delete succeeds", async () => {
    mockEnrollmentRepo.deleteForInstitution.mockResolvedValue(true);

    await academicEnrollmentService.deleteAcademicEnrollment(AE_ID, INST, actor);
    expect(mockEnrollmentRepo.deleteForInstitution).toHaveBeenCalledWith(expect.anything(), AE_ID, INST);
  });

  it("throws AcademicEnrollmentNotFoundError when not found", async () => {
    mockEnrollmentRepo.deleteForInstitution.mockResolvedValue(false);

    await expect(
      academicEnrollmentService.deleteAcademicEnrollment("missing", INST, actor),
    ).rejects.toThrow(AcademicEnrollmentNotFoundError);
  });

  it("delete 23503 maps to 409", async () => {
    mockEnrollmentRepo.deleteForInstitution.mockImplementation(() => {
      const error = new Error("foreign key violation") as Error & { code: string };
      error.code = "23503";
      throw error;
    });

    await expect(
      academicEnrollmentService.deleteAcademicEnrollment(AE_ID, INST, actor),
    ).rejects.toThrow(ConflictError);
  });
});
