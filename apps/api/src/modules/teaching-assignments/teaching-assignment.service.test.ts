import { describe, it, expect, vi, beforeEach } from "vitest";
import { teachingAssignmentService } from "./teaching-assignment.service.js";
import { teachingAssignmentRepository } from "./teaching-assignment.repository.js";
import { institutionMembershipRepository } from "../memberships/institution-membership.repository.js";
import { subjectOfferingRepository } from "../subject-offerings/subject-offering.repository.js";
import { resolveMembershipAuthorization } from "../../authorization/authorization-context.js";
import {
  TeachingAssignmentNotFoundError,
  InstitutionMembershipNotFoundError,
  SubjectOfferingNotFoundError,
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

vi.mock("./teaching-assignment.repository.js", () => ({
  teachingAssignmentRepository: {
    listForInstitution: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    deleteForInstitution: vi.fn(),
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

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn(),
}));

const mockTaRepo = vi.mocked(teachingAssignmentRepository);
const mockMembershipRepo = vi.mocked(institutionMembershipRepository);
const mockSoRepo = vi.mocked(subjectOfferingRepository);
const mockResolveAuth = vi.mocked(resolveMembershipAuthorization);

const INST = "inst-001";
const MEMBERSHIP_ID = "mem-001";
const SO_ID = "so-001";
const TA_ID = "ta-001";
const COHORT_ID = "cohort-001";

const mockMembership = { id: MEMBERSHIP_ID, institutionId: INST, status: "active" };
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
const mockTa = {
  id: TA_ID,
  institutionId: INST,
  institutionMembershipId: MEMBERSHIP_ID,
  subjectOfferingId: SO_ID,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── LIST ───────────────────────────────────────────────────────────

describe("teachingAssignmentService.listTeachingAssignments", () => {
  it("delegates to repository with filters", async () => {
    mockTaRepo.listForInstitution.mockResolvedValue([mockTa]);

    const result = await teachingAssignmentService.listTeachingAssignments(INST, {
      subjectOfferingId: SO_ID,
    });

    expect(mockTaRepo.listForInstitution).toHaveBeenCalledWith(INST, { subjectOfferingId: SO_ID });
    expect(result).toEqual([mockTa]);
  });
});

// ─── GET ────────────────────────────────────────────────────────────

describe("teachingAssignmentService.getTeachingAssignment", () => {
  it("returns assignment when found", async () => {
    mockTaRepo.findByIdForInstitution.mockResolvedValue(mockTa);

    const result = await teachingAssignmentService.getTeachingAssignment(TA_ID, INST);
    expect(result).toEqual(mockTa);
  });

  it("throws TeachingAssignmentNotFoundError when not found", async () => {
    mockTaRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      teachingAssignmentService.getTeachingAssignment("missing", INST),
    ).rejects.toThrow(TeachingAssignmentNotFoundError);
  });
});

// ─── CREATE ─────────────────────────────────────────────────────────

describe("teachingAssignmentService.createTeachingAssignment", () => {
  it("valid active teacher succeeds", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockResolveAuth.mockResolvedValue({ roles: ["teacher"], permissions: new Set(["academics.read"]) });
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockTaRepo.create.mockResolvedValue(mockTa);

    const result = await teachingAssignmentService.createTeachingAssignment(
      { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
      INST,
      actor,
    );

    expect(result).toEqual(mockTa);
    expect(mockResolveAuth).toHaveBeenCalledWith(MEMBERSHIP_ID);
  });

  it("target lacks teacher role", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockResolveAuth.mockResolvedValue({ roles: ["student"], permissions: new Set(["memberships.read"]) });

    await expect(
      teachingAssignmentService.createTeachingAssignment(
        { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
        INST,
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("target admin-only role rejected", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockResolveAuth.mockResolvedValue({ roles: ["admin"], permissions: new Set(["academics.manage"]) });

    await expect(
      teachingAssignmentService.createTeachingAssignment(
        { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
        INST,
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("target multi-role including teacher succeeds", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockResolveAuth.mockResolvedValue({ roles: ["admin", "teacher"], permissions: new Set(["academics.manage"]) });
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockTaRepo.create.mockResolvedValue(mockTa);

    const result = await teachingAssignmentService.createTeachingAssignment(
      { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
      INST,
      actor,
    );

    expect(result).toEqual(mockTa);
  });

  it("suspended target rejected", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "suspended" });

    await expect(
      teachingAssignmentService.createTeachingAssignment(
        { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
        INST,
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("invited target rejected", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "invited" });

    await expect(
      teachingAssignmentService.createTeachingAssignment(
        { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
        INST,
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("archived target rejected", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "archived" });

    await expect(
      teachingAssignmentService.createTeachingAssignment(
        { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
        INST,
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("archived offering rejected", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockResolveAuth.mockResolvedValue({ roles: ["teacher"], permissions: new Set(["academics.read"]) });
    mockSoRepo.findByIdForInstitution.mockResolvedValue({ ...mockSo, status: "archived" as const });

    await expect(
      teachingAssignmentService.createTeachingAssignment(
        { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
        INST,
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("duplicate 23505 mapped", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockResolveAuth.mockResolvedValue({ roles: ["teacher"], permissions: new Set(["academics.read"]) });
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockTaRepo.create.mockImplementation(() => {
      const error = new Error("duplicate key") as Error & { code: string };
      error.code = "23505";
      throw error;
    });

    await expect(
      teachingAssignmentService.createTeachingAssignment(
        { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
        INST,
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("membership missing", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      teachingAssignmentService.createTeachingAssignment(
        { institutionMembershipId: "missing", subjectOfferingId: SO_ID },
        INST,
        actor,
      ),
    ).rejects.toThrow(InstitutionMembershipNotFoundError);
  });

  it("offering missing", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockResolveAuth.mockResolvedValue({ roles: ["teacher"], permissions: new Set(["academics.read"]) });
    mockSoRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      teachingAssignmentService.createTeachingAssignment(
        { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: "missing" },
        INST,
        actor,
      ),
    ).rejects.toThrow(SubjectOfferingNotFoundError);
  });

  it("target authorization lookup uses target membership id", async () => {
    mockMembershipRepo.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockResolveAuth.mockResolvedValue({ roles: ["teacher"], permissions: new Set(["academics.read"]) });
    mockSoRepo.findByIdForInstitution.mockResolvedValue(mockSo);
    mockTaRepo.create.mockResolvedValue(mockTa);

    await teachingAssignmentService.createTeachingAssignment(
      { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
      INST,
      actor,
    );

    expect(mockResolveAuth).toHaveBeenCalledWith(MEMBERSHIP_ID);
  });
});

// ─── DELETE ─────────────────────────────────────────────────────────

describe("teachingAssignmentService.deleteTeachingAssignment", () => {
  it("delete succeeds", async () => {
    mockTaRepo.deleteForInstitution.mockResolvedValue(true);

    await teachingAssignmentService.deleteTeachingAssignment(TA_ID, INST, actor);
    expect(mockTaRepo.deleteForInstitution).toHaveBeenCalledWith(expect.anything(), TA_ID, INST);
  });

  it("throws TeachingAssignmentNotFoundError when not found", async () => {
    mockTaRepo.deleteForInstitution.mockResolvedValue(false);

    await expect(
      teachingAssignmentService.deleteTeachingAssignment("missing", INST, actor),
    ).rejects.toThrow(TeachingAssignmentNotFoundError);
  });
});
