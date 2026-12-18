import { describe, it, expect, vi, beforeEach } from "vitest";
import { academicCohortService } from "./academic-cohort.service.js";
import { academicCohortRepository } from "./academic-cohort.repository.js";
import { academicYearRepository } from "../academic-years/academic-year.repository.js";
import { academicProgramRepository } from "../academic-programs/academic-program.repository.js";
import { academicLevelRepository } from "../academic-levels/academic-level.repository.js";
import {
  AcademicCohortNotFoundError,
  AcademicYearNotFoundError,
  AcademicProgramNotFoundError,
  AcademicLevelNotFoundError,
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

vi.mock("./academic-cohort.repository.js", () => ({
  academicCohortRepository: {
    listForInstitution: vi.fn(),
    listByYear: vi.fn(),
    findByIdForInstitution: vi.fn(),
    findAncestorsForInstitution: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("../academic-years/academic-year.repository.js", () => ({
  academicYearRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

vi.mock("../academic-programs/academic-program.repository.js", () => ({
  academicProgramRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

vi.mock("../academic-levels/academic-level.repository.js", () => ({
  academicLevelRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

const mockCohortRepo = vi.mocked(academicCohortRepository);
const mockYearRepo = vi.mocked(academicYearRepository);
const mockProgramRepo = vi.mocked(academicProgramRepository);
const mockLevelRepo = vi.mocked(academicLevelRepository);

const mockYear = {
  id: "ay-001",
  institutionId: "inst-001",
  name: "2025-2026",
  startDate: "2025-09-01",
  endDate: "2026-06-30",
  status: "active" as const,
  lifecycleStatus: "current" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

const mockProgram = {
  id: "prog-001",
  institutionId: "inst-001",
  code: "CS",
  name: "Computer Science",
  description: null,
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

const mockLevel = {
  id: "level-001",
  institutionId: "inst-001",
  academicProgramId: "prog-001",
  sequence: 1,
  name: "Year 1",
  description: "First year",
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

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── LIST ───────────────────────────────────────────────────────────

describe("academicCohortService.listAcademicCohorts", () => {
  it("delegates to repository.listForInstitution when no academicYearId", async () => {
    mockCohortRepo.listForInstitution.mockResolvedValue([mockCohort]);

    const result = await academicCohortService.listAcademicCohorts("inst-001");

    expect(mockCohortRepo.listForInstitution).toHaveBeenCalledWith(expect.anything(), "inst-001");
    expect(mockCohortRepo.listByYear).not.toHaveBeenCalled();
    expect(result).toEqual([mockCohort]);
  });

  it("delegates to repository.listByYear when academicYearId is provided", async () => {
    mockCohortRepo.listByYear.mockResolvedValue([mockCohort]);

    const result = await academicCohortService.listAcademicCohorts("inst-001", "ay-001");

    expect(mockCohortRepo.listByYear).toHaveBeenCalledWith(expect.anything(), "inst-001", "ay-001");
    expect(mockCohortRepo.listForInstitution).not.toHaveBeenCalled();
    expect(result).toEqual([mockCohort]);
  });
});

// ─── GET ────────────────────────────────────────────────────────────

describe("academicCohortService.getAcademicCohort", () => {
  it("returns the record when found", async () => {
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);

    const result = await academicCohortService.getAcademicCohort("cohort-001", "inst-001");

    expect(mockCohortRepo.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "cohort-001", "inst-001");
    expect(result).toEqual(mockCohort);
  });

  it("throws AcademicCohortNotFoundError when not found", async () => {
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicCohortService.getAcademicCohort("cohort-missing", "inst-001"),
    ).rejects.toThrow(AcademicCohortNotFoundError);
  });
});

// ─── CREATE ─────────────────────────────────────────────────────────

describe("academicCohortService.createAcademicCohort", () => {
  it("merges institution_id and delegates to repository.create", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockCohortRepo.create.mockResolvedValue(mockCohort);

    const result = await academicCohortService.createAcademicCohort(
      {
        academic_year_id: "ay-001",
        academic_program_id: "prog-001",
        academic_level_id: "level-001",
        parent_cohort_id: null,
        name: "CS-2025-A",
        capacity: 40,
        status: "active",
      },
      "inst-001",
      actor,
    );

    expect(mockCohortRepo.create).toHaveBeenCalledWith(expect.anything(), {
      academic_year_id: "ay-001",
      academic_program_id: "prog-001",
      academic_level_id: "level-001",
      parent_cohort_id: null,
      name: "CS-2025-A",
      capacity: 40,
      status: "active",
      institution_id: "inst-001",
    });
    expect(result).toEqual(mockCohort);
  });

  it("throws AcademicYearNotFoundError when year not found", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-missing",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(AcademicYearNotFoundError);
  });

  it("throws AcademicProgramNotFoundError when program not found", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-001",
          academic_program_id: "prog-missing",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(AcademicProgramNotFoundError);
  });

  it("throws AcademicLevelNotFoundError when level not found", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-001",
          academic_program_id: "prog-001",
          academic_level_id: "level-missing",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(AcademicLevelNotFoundError);
  });

  it("rejects a level that belongs to a different selected program", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue({
      ...mockLevel,
      academicProgramId: "prog-other",
    });

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-001",
          academic_program_id: "prog-001",
          academic_level_id: "level-001",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toMatchObject({ code: "ACADEMIC_LEVEL_PROGRAM_MISMATCH" });
    expect(mockCohortRepo.create).not.toHaveBeenCalled();
  });

  it("throws AcademicCohortNotFoundError when parent not found", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-001",
          academic_program_id: "prog-001",
          academic_level_id: "level-001",
          parent_cohort_id: "cohort-parent-missing",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(AcademicCohortNotFoundError);
  });

  it("throws ConflictError when parent scope year mismatches", async () => {
    const parent = {
      ...mockCohort,
      id: "cohort-parent",
      academicYearId: "ay-different",
    };
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(parent);

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-001",
          academic_program_id: "prog-001",
          academic_level_id: "level-001",
          parent_cohort_id: "cohort-parent",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when parent scope program mismatches", async () => {
    const parent = {
      ...mockCohort,
      id: "cohort-parent",
      academicProgramId: "prog-different",
    };
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(parent);

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-001",
          academic_program_id: "prog-001",
          academic_level_id: "level-001",
          parent_cohort_id: "cohort-parent",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when parent scope level mismatches", async () => {
    const parent = {
      ...mockCohort,
      id: "cohort-parent",
      academicLevelId: "level-different",
    };
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(parent);

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-001",
          academic_program_id: "prog-001",
          academic_level_id: "level-001",
          parent_cohort_id: "cohort-parent",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("allows parent scope match with NULL == NULL for program and level", async () => {
    const parent = {
      ...mockCohort,
      id: "cohort-parent",
      academicProgramId: null,
      academicLevelId: null,
    };
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(parent);
    mockCohortRepo.findAncestorsForInstitution.mockResolvedValue({
      ancestorIds: [],
      cycleDetected: false,
    });
    mockCohortRepo.create.mockResolvedValue(mockCohort);

    await academicCohortService.createAcademicCohort(
      {
        academic_year_id: "ay-001",
        academic_program_id: null,
        academic_level_id: null,
        parent_cohort_id: "cohort-parent",
        name: "CS-2025-A",
      },
      "inst-001",
      actor,
    );

    expect(mockCohortRepo.create).toHaveBeenCalled();
  });

  it("throws ConflictError when cycle detected in parent ancestry", async () => {
    const parent = { ...mockCohort, id: "cohort-parent" };
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(parent);
    mockCohortRepo.findAncestorsForInstitution.mockResolvedValue({
      ancestorIds: [],
      cycleDetected: true,
    });

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-001",
          academic_program_id: "prog-001",
          academic_level_id: "level-001",
          parent_cohort_id: "cohort-parent",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when active cohort references archived year", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue({
      ...mockYear,
      status: "archived",
    });

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-001",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when active cohort references archived program", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue({
      ...mockProgram,
      status: "archived",
    });

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-001",
          academic_program_id: "prog-001",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when active cohort references archived level", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue({
      ...mockLevel,
      status: "archived",
    });

    await expect(
      academicCohortService.createAcademicCohort(
        {
          academic_year_id: "ay-001",
          academic_program_id: "prog-001",
          academic_level_id: "level-001",
          name: "CS-2025-A",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("allows creating archived cohort even with archived parent", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue({
      ...mockYear,
      status: "archived",
    });
    mockCohortRepo.create.mockResolvedValue({ ...mockCohort, status: "archived" });

    const result = await academicCohortService.createAcademicCohort(
      {
        academic_year_id: "ay-001",
        name: "CS-2025-A",
        status: "archived",
      },
      "inst-001",
      actor,
    );

    expect(result.status).toBe("archived");
  });
});

// ─── UPDATE ─────────────────────────────────────────────────────────

describe("academicCohortService.updateAcademicCohort", () => {
  it("delegates to repository.update", async () => {
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockCohortRepo.update.mockResolvedValue({ ...mockCohort, name: "CS-2025-B" });

    const result = await academicCohortService.updateAcademicCohort("cohort-001", "inst-001", {
      name: "CS-2025-B",
    }, actor);

    expect(mockCohortRepo.update).toHaveBeenCalledWith(expect.anything(), "cohort-001", "inst-001", {
      name: "CS-2025-B",
    });
    expect(result.name).toBe("CS-2025-B");
  });

  it("throws AcademicCohortNotFoundError when not found", async () => {
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicCohortService.updateAcademicCohort("cohort-missing", "inst-001", { name: "Updated" }, actor),
    ).rejects.toThrow(AcademicCohortNotFoundError);
  });

  it("throws ConflictError when self-parenting attempted", async () => {
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);

    await expect(
      academicCohortService.updateAcademicCohort("cohort-001", "inst-001", {
        parent_cohort_id: "cohort-001",
      }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when updating parent would create cycle", async () => {
    const parent = { ...mockCohort, id: "cohort-parent" };
    mockCohortRepo.findByIdForInstitution
      .mockResolvedValueOnce(mockCohort)
      .mockResolvedValueOnce(parent);
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockCohortRepo.findAncestorsForInstitution.mockResolvedValue({
      ancestorIds: ["cohort-001"],
      cycleDetected: false,
    });

    await expect(
      academicCohortService.updateAcademicCohort("cohort-001", "inst-001", {
        parent_cohort_id: "cohort-parent",
      }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("throws AcademicCohortNotFoundError when repository.update returns null", async () => {
    mockCohortRepo.findByIdForInstitution.mockResolvedValue(mockCohort);
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockCohortRepo.update.mockResolvedValue(null);

    await expect(
      academicCohortService.updateAcademicCohort("cohort-001", "inst-001", { name: "Updated" }, actor),
    ).rejects.toThrow(AcademicCohortNotFoundError);
  });
});

// ─── DELETE ─────────────────────────────────────────────────────────

describe("academicCohortService.deleteAcademicCohort", () => {
  it("delegates to repository.delete", async () => {
    mockCohortRepo.delete.mockResolvedValue(true);

    await academicCohortService.deleteAcademicCohort("cohort-001", "inst-001", actor);

    expect(mockCohortRepo.delete).toHaveBeenCalledWith(expect.anything(), "cohort-001", "inst-001");
  });

  it("throws AcademicCohortNotFoundError when not found", async () => {
    mockCohortRepo.delete.mockResolvedValue(false);

    await expect(
      academicCohortService.deleteAcademicCohort("cohort-missing", "inst-001", actor),
    ).rejects.toThrow(AcademicCohortNotFoundError);
  });
});
