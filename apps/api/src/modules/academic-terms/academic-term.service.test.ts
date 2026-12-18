import { describe, it, expect, vi, beforeEach } from "vitest";
import { academicTermService } from "./academic-term.service.js";
import { academicTermRepository } from "./academic-term.repository.js";
import { academicYearRepository } from "../academic-years/academic-year.repository.js";
import {
  AcademicTermNotFoundError,
  AcademicYearNotFoundError,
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
    execute: vi.fn().mockResolvedValue(undefined),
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

vi.mock("./academic-term.repository.js", () => ({
  academicTermRepository: {
    listForInstitution: vi.fn(),
    listByYear: vi.fn(),
    findByIdForInstitution: vi.fn(),
    findByIdForInstitutionForUpdate: vi.fn(),
    findOverlappingTermsForYear: vi.fn(),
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

const mockTermRepo = vi.mocked(academicTermRepository);
const mockYearRepo = vi.mocked(academicYearRepository);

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

beforeEach(() => {
  vi.clearAllMocks();
  mockTermRepo.findByIdForInstitutionForUpdate.mockImplementation(
    (db, id, institutionId) => mockTermRepo.findByIdForInstitution(db, id, institutionId),
  );
});

// ─── LIST ───────────────────────────────────────────────────────────

describe("academicTermService.listAcademicTerms", () => {
  it("delegates to repository.listForInstitution when no academicYearId", async () => {
    mockTermRepo.listForInstitution.mockResolvedValue([mockTerm]);

    const result = await academicTermService.listAcademicTerms("inst-001");

    expect(mockTermRepo.listForInstitution).toHaveBeenCalledWith(expect.anything(), "inst-001");
    expect(mockTermRepo.listByYear).not.toHaveBeenCalled();
    expect(result).toEqual([mockTerm]);
  });

  it("delegates to repository.listByYear when academicYearId is provided", async () => {
    mockTermRepo.listByYear.mockResolvedValue([mockTerm]);

    const result = await academicTermService.listAcademicTerms("inst-001", "ay-001");

    expect(mockTermRepo.listByYear).toHaveBeenCalledWith(expect.anything(), "inst-001", "ay-001");
    expect(mockTermRepo.listForInstitution).not.toHaveBeenCalled();
    expect(result).toEqual([mockTerm]);
  });
});

// ─── GET ────────────────────────────────────────────────────────────

describe("academicTermService.getAcademicTerm", () => {
  it("returns the record when found", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);

    const result = await academicTermService.getAcademicTerm("at-001", "inst-001");

    expect(mockTermRepo.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "at-001", "inst-001");
    expect(result).toEqual(mockTerm);
  });

  it("throws AcademicTermNotFoundError when not found", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicTermService.getAcademicTerm("at-missing", "inst-001"),
    ).rejects.toThrow(AcademicTermNotFoundError);
  });
});

// ─── CREATE ─────────────────────────────────────────────────────────

describe("academicTermService.createAcademicTerm", () => {
  it("maps camelCase to snake_case and delegates to repository.create", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockTermRepo.findOverlappingTermsForYear.mockResolvedValue([]);
    mockTermRepo.create.mockResolvedValue(mockTerm);

    const result = await academicTermService.createAcademicTerm(
      {
        academicYearId: "ay-001",
        sequence: 1,
        name: "Term 1",
        startDate: "2025-09-01",
        endDate: "2025-12-20",
      },
      "inst-001",
      actor,
    );

    expect(mockTermRepo.create).toHaveBeenCalledWith(expect.anything(), {
      institution_id: "inst-001",
      academic_year_id: "ay-001",
      sequence: 1,
      name: "Term 1",
      start_date: "2025-09-01",
      end_date: "2025-12-20",
      status: "active",
    });
    expect(result).toEqual(mockTerm);
  });

  it("defaults status to active when not provided", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockTermRepo.findOverlappingTermsForYear.mockResolvedValue([]);
    mockTermRepo.create.mockResolvedValue(mockTerm);

    await academicTermService.createAcademicTerm(
      {
        academicYearId: "ay-001",
        sequence: 1,
        name: "Term 1",
        startDate: "2025-09-01",
        endDate: "2025-12-20",
      },
      "inst-001",
      actor,
    );

    expect(mockTermRepo.create).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: "active" }),
    );
  });

  it("throws AcademicYearNotFoundError when year not found", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicTermService.createAcademicTerm(
        {
          academicYearId: "ay-missing",
          sequence: 1,
          name: "Term 1",
          startDate: "2025-09-01",
          endDate: "2025-12-20",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(AcademicYearNotFoundError);
  });

  it("throws ConflictError when dates extend before academic year start", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);

    await expect(
      academicTermService.createAcademicTerm(
        {
          academicYearId: "ay-001",
          sequence: 1,
          name: "Term 1",
          startDate: "2025-08-01",
          endDate: "2025-12-20",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when dates extend after academic year end", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);

    await expect(
      academicTermService.createAcademicTerm(
        {
          academicYearId: "ay-001",
          sequence: 1,
          name: "Term 1",
          startDate: "2025-09-01",
          endDate: "2026-07-01",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when active term references archived year", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue({
      ...mockYear,
      status: "archived",
    });

    await expect(
      academicTermService.createAcademicTerm(
        {
          academicYearId: "ay-001",
          sequence: 1,
          name: "Term 1",
          startDate: "2025-09-01",
          endDate: "2025-12-20",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("allows creating archived term even with archived year", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue({
      ...mockYear,
      status: "archived",
    });
    mockTermRepo.create.mockResolvedValue({ ...mockTerm, status: "archived" });

    const result = await academicTermService.createAcademicTerm(
      {
        academicYearId: "ay-001",
        sequence: 1,
        name: "Term 1",
        startDate: "2025-09-01",
        endDate: "2025-12-20",
        status: "archived",
      },
      "inst-001",
      actor,
    );

    expect(result.status).toBe("archived");
  });

  it("throws ConflictError when overlapping active term exists", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockTermRepo.findOverlappingTermsForYear.mockResolvedValue([
      { id: "at-existing" } as never,
    ]);

    await expect(
      academicTermService.createAcademicTerm(
        {
          academicYearId: "ay-001",
          sequence: 2,
          name: "Term 2",
          startDate: "2025-10-01",
          endDate: "2025-12-20",
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(ConflictError);
  });

  it("skips overlap check for archived terms", async () => {
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockTermRepo.create.mockResolvedValue({ ...mockTerm, status: "archived" });

    await academicTermService.createAcademicTerm(
      {
        academicYearId: "ay-001",
        sequence: 1,
        name: "Term 1",
        startDate: "2025-09-01",
        endDate: "2025-12-20",
        status: "archived",
      },
      "inst-001",
      actor,
    );

    expect(mockTermRepo.findOverlappingTermsForYear).not.toHaveBeenCalled();
  });
});

// ─── UPDATE ─────────────────────────────────────────────────────────

describe("academicTermService.updateAcademicTerm", () => {
  it("builds updateData from defined fields and delegates to repository.update", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockTermRepo.findOverlappingTermsForYear.mockResolvedValue([]);
    mockTermRepo.update.mockResolvedValue({ ...mockTerm, name: "Term 1 Updated" });

    const result = await academicTermService.updateAcademicTerm("at-001", "inst-001", {
      name: "Term 1 Updated",
    }, actor);

    expect(mockTermRepo.update).toHaveBeenCalledWith(expect.anything(), "at-001", "inst-001", {
      name: "Term 1 Updated",
    });
    expect(result.name).toBe("Term 1 Updated");
  });

  it("throws AcademicTermNotFoundError when not found", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicTermService.updateAcademicTerm("at-missing", "inst-001", { name: "Updated" }, actor),
    ).rejects.toThrow(AcademicTermNotFoundError);
  });

  it("builds effective state from existing + patch", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockTermRepo.findOverlappingTermsForYear.mockResolvedValue([]);
    mockTermRepo.update.mockResolvedValue(mockTerm);

    await academicTermService.updateAcademicTerm("at-001", "inst-001", {
      startDate: "2025-10-01",
    }, actor);

    expect(mockTermRepo.findOverlappingTermsForYear).toHaveBeenCalledWith(expect.anything(), "inst-001",
      "ay-001",
      "2025-10-01",
      "2025-12-20",
      "at-001",
      true,
    );
  });

  it("throws ConflictError when effective dates extend before year start", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);

    await expect(
      academicTermService.updateAcademicTerm("at-001", "inst-001", {
        startDate: "2025-08-01",
      }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("throws ConflictError when effective dates extend after year end", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);

    await expect(
      academicTermService.updateAcademicTerm("at-001", "inst-001", {
        endDate: "2026-07-01",
      }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("throws AcademicYearNotFoundError when effective year not found", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockYearRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicTermService.updateAcademicTerm("at-001", "inst-001", {
        academicYearId: "ay-missing",
      }, actor),
    ).rejects.toThrow(AcademicYearNotFoundError);
  });

  it("throws ConflictError when active term references archived year via update", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockYearRepo.findByIdForInstitution.mockResolvedValue({
      ...mockYear,
      status: "archived",
    });

    await expect(
      academicTermService.updateAcademicTerm("at-001", "inst-001", {}, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("allows archiving an active term that references an archived year", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockYearRepo.findByIdForInstitution.mockResolvedValue({
      ...mockYear,
      status: "archived",
    });
    mockTermRepo.update.mockResolvedValue({ ...mockTerm, status: "archived" });

    const result = await academicTermService.updateAcademicTerm("at-001", "inst-001", {
      status: "archived",
    }, actor);

    expect(result.status).toBe("archived");
  });

  it("throws ConflictError when overlapping active term exists (excluding self)", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockTermRepo.findOverlappingTermsForYear.mockResolvedValue([
      { id: "at-other" } as never,
    ]);

    await expect(
      academicTermService.updateAcademicTerm("at-001", "inst-001", {
        startDate: "2025-10-01",
      }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("throws AcademicTermNotFoundError when repository.update returns null", async () => {
    mockTermRepo.findByIdForInstitution.mockResolvedValue(mockTerm);
    mockYearRepo.findByIdForInstitution.mockResolvedValue(mockYear);
    mockTermRepo.findOverlappingTermsForYear.mockResolvedValue([]);
    mockTermRepo.update.mockResolvedValue(null);

    await expect(
      academicTermService.updateAcademicTerm("at-001", "inst-001", { name: "Updated" }, actor),
    ).rejects.toThrow(AcademicTermNotFoundError);
  });
});

// ─── DELETE ─────────────────────────────────────────────────────────

describe("academicTermService.deleteAcademicTerm", () => {
  it("delegates to repository.delete", async () => {
    mockTermRepo.delete.mockResolvedValue(true);

    await academicTermService.deleteAcademicTerm("at-001", "inst-001", actor);

    expect(mockTermRepo.delete).toHaveBeenCalledWith(expect.anything(), "at-001", "inst-001");
  });

  it("throws AcademicTermNotFoundError when not found", async () => {
    mockTermRepo.delete.mockResolvedValue(false);

    await expect(
      academicTermService.deleteAcademicTerm("at-missing", "inst-001", actor),
    ).rejects.toThrow(AcademicTermNotFoundError);
  });
});
