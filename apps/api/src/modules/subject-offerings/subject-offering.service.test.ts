import { describe, it, expect, vi, beforeEach } from "vitest";
import { subjectOfferingService } from "./subject-offering.service.js";
import { subjectOfferingRepository } from "./subject-offering.repository.js";
import { subjectRepository } from "../subjects/subject.repository.js";
import { academicTermRepository } from "../academic-terms/academic-term.repository.js";
import { academicCohortRepository } from "../academic-cohorts/academic-cohort.repository.js";
import {
  SubjectOfferingNotFoundError,
  SubjectNotFoundError,
  AcademicTermNotFoundError,
  AcademicCohortNotFoundError,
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
const mockAssignmentRepository = vi.hoisted(() => ({ existsForOffering: vi.fn() }));
const mockExistsAssessmentsForOffering = vi.hoisted(() => vi.fn());
const mockGradeItemRepository = vi.hoisted(() => ({ existsItemsForOffering: vi.fn().mockResolvedValue(false) }));
const mockContentRepository = vi.hoisted(() => ({ hasItemsForOffering: vi.fn().mockResolvedValue(false) }));

vi.mock("../../lib/db/database.js", () => ({
  getDb: () => ({ transaction: (callback: (tx: object) => unknown) => callback(transactionExecutor) }),
}));
vi.mock("../assignments/assignment.repository.js", () => ({ assignmentRepository: mockAssignmentRepository }));
vi.mock("../assessments/assessment.repository.js", () => ({ existsAssessmentsForOffering: mockExistsAssessmentsForOffering }));
vi.mock("../grades/grade-item.repository.js", () => ({ gradeItemRepository: mockGradeItemRepository }));
vi.mock("../content/content.repository.js", () => ({ contentRepository: mockContentRepository }));

vi.mock("./subject-offering.repository.js", () => ({
  subjectOfferingRepository: {
    listForInstitution: vi.fn(),
    listByTerm: vi.fn(),
    listByCohort: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findByIdForInstitutionLocked: vi.fn(),
    deleteWithExecutor: vi.fn(),
  },
}));

vi.mock("../subjects/subject.repository.js", () => ({
  subjectRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

vi.mock("../academic-terms/academic-term.repository.js", () => ({
  academicTermRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

vi.mock("../academic-cohorts/academic-cohort.repository.js", () => ({
  academicCohortRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

const mockOfferingRepo = vi.mocked(subjectOfferingRepository);
const mockSubjectRepo = vi.mocked(subjectRepository);
const mockTermRepo = vi.mocked(academicTermRepository);
const mockCohortRepo = vi.mocked(academicCohortRepository);

const mockSubject = {
  id: "subj-001",
  institutionId: "inst-001",
  code: "CS101",
  name: "Intro to CS",
  description: null,
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

const mockTerm = {
  id: "at-001",
  institutionId: "inst-001",
  academicYearId: "ay-001",
  sequence: 1,
  name: "Term 1",
  startDate: "2025-09-01",
  endDate: "2025-12-20",
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

const mockCohort = {
  id: "cohort-001",
  institutionId: "inst-001",
  academicYearId: "ay-001",
  academicProgramId: "prog-001",
  academicLevelId: "level-001",
  parentCohortId: null,
  name: "CS-2025-A",
  capacity: 40,
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

const mockOffering = {
  id: "so-001",
  institutionId: "inst-001",
  subjectId: "subj-001",
  academicTermId: "at-001",
  academicCohortId: "cohort-001",
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

beforeEach(() => {
  vi.clearAllMocks();
  mockAssignmentRepository.existsForOffering.mockResolvedValue(false);
  mockContentRepository.hasItemsForOffering.mockResolvedValue(false);
  mockOfferingRepo.findByIdForInstitutionLocked.mockResolvedValue(mockOffering);
});

// ─── LIST ───────────────────────────────────────────────────────────

describe("subjectOfferingService.list", () => {
  it("delegates to repository.listForInstitution when no filters", async () => {
    mockOfferingRepo.listForInstitution.mockResolvedValue([mockOffering]);

    const result = await subjectOfferingService.list("inst-001");

    expect(mockOfferingRepo.listForInstitution).toHaveBeenCalledWith(expect.anything(), "inst-001");
    expect(mockOfferingRepo.listByTerm).not.toHaveBeenCalled();
    expect(mockOfferingRepo.listByCohort).not.toHaveBeenCalled();
    expect(result).toEqual([mockOffering]);
  });

  it("delegates to repository.listByTerm when academicTermId filter is provided", async () => {
    mockOfferingRepo.listByTerm.mockResolvedValue([mockOffering]);

    const result = await subjectOfferingService.list("inst-001", { academicTermId: "at-001" });

    expect(mockOfferingRepo.listByTerm).toHaveBeenCalledWith(expect.anything(), "inst-001", "at-001");
    expect(mockOfferingRepo.listByCohort).not.toHaveBeenCalled();
    expect(mockOfferingRepo.listForInstitution).not.toHaveBeenCalled();
    expect(result).toEqual([mockOffering]);
  });

  it("delegates to repository.listByCohort when academicCohortId filter is provided", async () => {
    mockOfferingRepo.listByCohort.mockResolvedValue([mockOffering]);

    const result = await subjectOfferingService.list("inst-001", { academicCohortId: "cohort-001" });

    expect(mockOfferingRepo.listByCohort).toHaveBeenCalledWith(expect.anything(), "inst-001", "cohort-001");
    expect(mockOfferingRepo.listByTerm).not.toHaveBeenCalled();
    expect(mockOfferingRepo.listForInstitution).not.toHaveBeenCalled();
    expect(result).toEqual([mockOffering]);
  });
});

// ─── GET ────────────────────────────────────────────────────────────

describe("subjectOfferingService.get", () => {
  it("returns the record when found", async () => {
    mockOfferingRepo.findByIdForInstitution.mockResolvedValue(mockOffering);

    const result = await subjectOfferingService.get("so-001", "inst-001");

    expect(mockOfferingRepo.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "so-001", "inst-001");
    expect(result).toEqual(mockOffering);
  });

  it("throws SubjectOfferingNotFoundError when not found", async () => {
    mockOfferingRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      subjectOfferingService.get("so-missing", "inst-001"),
    ).rejects.toThrow(SubjectOfferingNotFoundError);
  });
});

// ─── CREATE ─────────────────────────────────────────────────────────

describe("subjectOfferingService.create", () => {
  it("validates all references and delegates to repository.create", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(mockSubject);
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockOfferingRepo.create.mockResolvedValue(mockOffering);

    const input = {
      institution_id: "inst-001",
      subject_id: "subj-001",
      academic_term_id: "at-001",
      academic_cohort_id: "cohort-001",
      status: "active" as const,
    };

    const result = await subjectOfferingService.create(input, actor);

    expect(mockSubjectRepo.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "subj-001", "inst-001");
    expect(mockTermRepo.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "at-001", "inst-001");
    expect(mockCohortRepo.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "cohort-001", "inst-001");
    expect(mockOfferingRepo.create).toHaveBeenCalledWith(expect.anything(), input);
    expect(result).toEqual(mockOffering);
  });

  it("throws SubjectNotFoundError when subject not found", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      subjectOfferingService.create({
        institution_id: "inst-001",
        subject_id: "subj-missing",
        academic_term_id: "at-001",
        academic_cohort_id: "cohort-001",
      }, actor),
    ).rejects.toThrow(SubjectNotFoundError);
  });

  it("throws AcademicTermNotFoundError when term not found", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(mockSubject);
    mockTermRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      subjectOfferingService.create({
        institution_id: "inst-001",
        subject_id: "subj-001",
        academic_term_id: "at-missing",
        academic_cohort_id: "cohort-001",
      }, actor),
    ).rejects.toThrow(AcademicTermNotFoundError);
  });

  it("throws AcademicCohortNotFoundError when cohort not found", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(mockSubject);
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      subjectOfferingService.create({
        institution_id: "inst-001",
        subject_id: "subj-001",
        academic_term_id: "at-001",
        academic_cohort_id: "cohort-missing",
      }, actor),
    ).rejects.toThrow(AcademicCohortNotFoundError);
  });

  it("throws ConflictError when term and cohort belong to different years", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(mockSubject);
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue({
      ...mockCohort,
      academicYearId: "ay-different",
    });

    await expect(
      subjectOfferingService.create({
        institution_id: "inst-001",
        subject_id: "subj-001",
        academic_term_id: "at-001",
        academic_cohort_id: "cohort-001",
      }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when active offering references archived subject", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue({
      ...mockSubject,
      status: "archived",
    });
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);

    await expect(
      subjectOfferingService.create({
        institution_id: "inst-001",
        subject_id: "subj-001",
        academic_term_id: "at-001",
        academic_cohort_id: "cohort-001",
      }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when active offering references archived term", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(mockSubject);
    mockTermRepo.findByIdForInstitution.mockResolvedValue({
      ...mockTerm,
      status: "archived",
    });
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);

    await expect(
      subjectOfferingService.create({
        institution_id: "inst-001",
        subject_id: "subj-001",
        academic_term_id: "at-001",
        academic_cohort_id: "cohort-001",
      }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when active offering references archived cohort", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(mockSubject);
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue({
      ...mockCohort,
      status: "archived",
    });

    await expect(
      subjectOfferingService.create({
        institution_id: "inst-001",
        subject_id: "subj-001",
        academic_term_id: "at-001",
        academic_cohort_id: "cohort-001",
      }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("allows creating archived offering even with archived parent", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue({
      ...mockSubject,
      status: "archived",
    });
    mockTermRepo.findByIdForInstitution.mockResolvedValue({
      ...mockTerm,
      status: "archived",
    });
    mockCohortRepo.findByIdForInstitution.mockResolvedValue({
      ...mockCohort,
      status: "archived",
    });
    mockOfferingRepo.create.mockResolvedValue({ ...mockOffering, status: "archived" });

    const result = await subjectOfferingService.create({
      institution_id: "inst-001",
      subject_id: "subj-001",
      academic_term_id: "at-001",
      academic_cohort_id: "cohort-001",
      status: "archived",
    }, actor);

    expect(result.status).toBe("archived");
  });

  it("defaults status to active when not provided", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(mockSubject);
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockOfferingRepo.create.mockResolvedValue(mockOffering);

    await subjectOfferingService.create({
      institution_id: "inst-001",
      subject_id: "subj-001",
      academic_term_id: "at-001",
      academic_cohort_id: "cohort-001",
    }, actor);

    expect(mockOfferingRepo.create).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: "active" }),
    );
  });
});

// ─── UPDATE ─────────────────────────────────────────────────────────

describe("subjectOfferingService.update", () => {
  it("delegates to repository.update", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(mockSubject);
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockOfferingRepo.update.mockResolvedValue(mockOffering);

    const result = await subjectOfferingService.update("so-001", "inst-001", {
      status: "archived",
    }, actor);

    expect(mockOfferingRepo.update).toHaveBeenCalledWith(expect.anything(), "so-001", "inst-001", {
      status: "archived",
    });
    expect(result).toEqual(mockOffering);
  });

  it("prevents changing offering context after assignments are linked", async () => {
    mockAssignmentRepository.existsForOffering.mockResolvedValue(true);

    await expect(
      subjectOfferingService.update(
        "so-001",
        "inst-001",
        { academic_cohort_id: "cohort-002" },
        actor,
      ),
    ).rejects.toMatchObject({ code: "SUBJECT_OFFERING_HISTORY_IN_USE" });
    expect(mockOfferingRepo.update).not.toHaveBeenCalled();
  });

  it("throws SubjectOfferingNotFoundError when not found", async () => {
    mockOfferingRepo.findByIdForInstitutionLocked.mockResolvedValue(null);

    await expect(
      subjectOfferingService.update("so-missing", "inst-001", { status: "archived" }, actor),
    ).rejects.toThrow(SubjectOfferingNotFoundError);
  });

  it("throws SubjectOfferingNotFoundError when repository.update returns null", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(mockSubject);
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockOfferingRepo.update.mockResolvedValue(null);

    await expect(
      subjectOfferingService.update("so-001", "inst-001", { status: "archived" }, actor),
    ).rejects.toThrow(SubjectOfferingNotFoundError);
  });

  it("builds effective state from existing + patch for year consistency check", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(mockSubject);
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockOfferingRepo.update.mockResolvedValue(mockOffering);

    await subjectOfferingService.update("so-001", "inst-001", {
      academic_term_id: "at-001",
    }, actor);

    expect(mockTermRepo.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "at-001", "inst-001");
  });

  it("throws ConflictError when effective term and cohort have different years", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue(mockSubject);
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue({
      ...mockCohort,
      academicYearId: "ay-different",
    });

    await expect(
      subjectOfferingService.update("so-001", "inst-001", {}, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when effective subject is archived and status is active", async () => {
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue({
      ...mockSubject,
      status: "archived",
    });
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);

    await expect(
      subjectOfferingService.update("so-001", "inst-001", {}, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("allows archiving when subject is archived", async () => {
    mockOfferingRepo.findByIdForInstitution.mockResolvedValue(mockOffering);
    mockSubjectRepo.findByIdForInstitution.mockResolvedValue({
      ...mockSubject,
      status: "archived",
    });
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockOfferingRepo.update.mockResolvedValue({ ...mockOffering, status: "archived" });

    const result = await subjectOfferingService.update("so-001", "inst-001", {
      status: "archived",
    }, actor);

    expect(result.status).toBe("archived");
  });
});

// ─── DELETE ─────────────────────────────────────────────────────────

describe("subjectOfferingService.delete", () => {
  it("deletes the locked offering when no assignment depends on it", async () => {
    mockOfferingRepo.findByIdForInstitutionLocked.mockResolvedValue(mockOffering);
    mockOfferingRepo.deleteWithExecutor.mockResolvedValue(true);
    mockExistsAssessmentsForOffering.mockResolvedValue(false);

    await subjectOfferingService.delete("so-001", "inst-001", actor);

    expect(mockAssignmentRepository.existsForOffering).toHaveBeenCalledWith(
      transactionExecutor,
      "inst-001",
      "so-001",
    );
    expect(mockOfferingRepo.deleteWithExecutor).toHaveBeenCalledWith(transactionExecutor, "so-001", "inst-001");
  });

  it("throws SubjectOfferingNotFoundError when not found", async () => {
    mockOfferingRepo.findByIdForInstitutionLocked.mockResolvedValue(null);

    await expect(
      subjectOfferingService.delete("so-missing", "inst-001", actor),
    ).rejects.toThrow(SubjectOfferingNotFoundError);
  });
});
