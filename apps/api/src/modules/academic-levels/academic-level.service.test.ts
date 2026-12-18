import { describe, it, expect, vi, beforeEach } from "vitest";
import { academicLevelService } from "./academic-level.service.js";
import { academicLevelRepository } from "./academic-level.repository.js";
import { academicProgramRepository } from "../academic-programs/academic-program.repository.js";
import {
  AcademicLevelNotFoundError,
  AcademicProgramNotFoundError,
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

vi.mock("./academic-level.repository.js", () => ({
  academicLevelRepository: {
    listForInstitution: vi.fn(),
    listByProgram: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("../academic-programs/academic-program.repository.js", () => ({
  academicProgramRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

const mockLevelRepo = vi.mocked(academicLevelRepository);
const mockProgramRepo = vi.mocked(academicProgramRepository);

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
  description: "First year of study",
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── LIST ───────────────────────────────────────────────────────────

describe("academicLevelService.list", () => {
  it("delegates to repository.listForInstitution when no academicProgramId", async () => {
    mockLevelRepo.listForInstitution.mockResolvedValue([mockLevel]);

    const result = await academicLevelService.list("inst-001");

    expect(mockLevelRepo.listForInstitution).toHaveBeenCalledWith(expect.anything(), "inst-001");
    expect(mockLevelRepo.listByProgram).not.toHaveBeenCalled();
    expect(result).toEqual([mockLevel]);
  });

  it("delegates to repository.listByProgram when academicProgramId is provided", async () => {
    mockLevelRepo.listByProgram.mockResolvedValue([mockLevel]);

    const result = await academicLevelService.list("inst-001", "prog-001");

    expect(mockLevelRepo.listByProgram).toHaveBeenCalledWith(expect.anything(), "inst-001", "prog-001");
    expect(mockLevelRepo.listForInstitution).not.toHaveBeenCalled();
    expect(result).toEqual([mockLevel]);
  });
});

// ─── GET ────────────────────────────────────────────────────────────

describe("academicLevelService.get", () => {
  it("returns the record when found", async () => {
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);

    const result = await academicLevelService.get("level-001", "inst-001");

    expect(mockLevelRepo.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "level-001", "inst-001");
    expect(result).toEqual(mockLevel);
  });

  it("throws AcademicLevelNotFoundError when not found", async () => {
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicLevelService.get("level-missing", "inst-001"),
    ).rejects.toThrow(AcademicLevelNotFoundError);
  });
});

// ─── CREATE ─────────────────────────────────────────────────────────

describe("academicLevelService.create", () => {
  it("creates with defaults and delegates to repository.create", async () => {
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.create.mockResolvedValue(mockLevel);

    const result = await academicLevelService.create({
      institution_id: "inst-001",
      academic_program_id: "prog-001",
      sequence: 1,
      name: "Year 1",
      description: "First year of study",
    }, actor);

    expect(mockLevelRepo.create).toHaveBeenCalledWith(expect.anything(), {
      institution_id: "inst-001",
      academic_program_id: "prog-001",
      sequence: 1,
      name: "Year 1",
      description: "First year of study",
      status: "active",
    });
    expect(result).toEqual(mockLevel);
  });

  it("defaults description to null and status to active", async () => {
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.create.mockResolvedValue(mockLevel);

    await academicLevelService.create({
      institution_id: "inst-001",
      academic_program_id: "prog-001",
      sequence: 1,
      name: "Year 1",
    }, actor);

    expect(mockLevelRepo.create).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ description: null, status: "active" }),
    );
  });

  it("throws AcademicProgramNotFoundError when program not found", async () => {
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicLevelService.create({
        institution_id: "inst-001",
        academic_program_id: "prog-missing",
        sequence: 1,
        name: "Year 1",
      }, actor),
    ).rejects.toThrow(AcademicProgramNotFoundError);
  });

  it("throws ConflictError when active level references archived program", async () => {
    mockProgramRepo.findByIdForInstitution.mockResolvedValue({
      ...mockProgram,
      status: "archived",
    });

    await expect(
      academicLevelService.create({
        institution_id: "inst-001",
        academic_program_id: "prog-001",
        sequence: 1,
        name: "Year 1",
      }, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("allows creating archived level even with archived program", async () => {
    mockProgramRepo.findByIdForInstitution.mockResolvedValue({
      ...mockProgram,
      status: "archived",
    });
    mockLevelRepo.create.mockResolvedValue({ ...mockLevel, status: "archived" });

    const result = await academicLevelService.create({
      institution_id: "inst-001",
      academic_program_id: "prog-001",
      sequence: 1,
      name: "Year 1",
      status: "archived",
    }, actor);

    expect(result.status).toBe("archived");
  });
});

// ─── UPDATE ─────────────────────────────────────────────────────────

describe("academicLevelService.update", () => {
  it("checks existence then delegates to repository.update", async () => {
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.update.mockResolvedValue({ ...mockLevel, name: "Year 1 Updated" });

    const result = await academicLevelService.update("level-001", "inst-001", {
      name: "Year 1 Updated",
    }, actor);

    expect(mockLevelRepo.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "level-001", "inst-001");
    expect(mockLevelRepo.update).toHaveBeenCalledWith(expect.anything(), "level-001", "inst-001", {
      name: "Year 1 Updated",
    });
    expect(result.name).toBe("Year 1 Updated");
  });

  it("throws AcademicLevelNotFoundError when record not found for existence check", async () => {
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicLevelService.update("level-missing", "inst-001", { name: "Updated" }, actor),
    ).rejects.toThrow(AcademicLevelNotFoundError);

    expect(mockLevelRepo.update).not.toHaveBeenCalled();
  });

  it("throws AcademicLevelNotFoundError when repository.update returns null", async () => {
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.update.mockResolvedValue(null);

    await expect(
      academicLevelService.update("level-001", "inst-001", { name: "Updated" }, actor),
    ).rejects.toThrow(AcademicLevelNotFoundError);
  });

  it("builds effective program id from existing + patch", async () => {
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(mockProgram);
    mockLevelRepo.update.mockResolvedValue(mockLevel);

    await academicLevelService.update("level-001", "inst-001", {
      name: "Updated",
    }, actor);

    expect(mockProgramRepo.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "prog-001", "inst-001");
  });

  it("validates patched program exists", async () => {
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicLevelService.update("level-001", "inst-001", {
        academic_program_id: "prog-missing",
      }, actor),
    ).rejects.toThrow(AcademicProgramNotFoundError);
  });

  it("throws ConflictError when effective status is active and program is archived", async () => {
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue({
      ...mockProgram,
      status: "archived",
    });

    await expect(
      academicLevelService.update("level-001", "inst-001", {}, actor),
    ).rejects.toThrow(ConflictError);
  });

  it("allows archiving a level that references an archived program", async () => {
    mockLevelRepo.findByIdForInstitution.mockResolvedValue(mockLevel);
    mockProgramRepo.findByIdForInstitution.mockResolvedValue({
      ...mockProgram,
      status: "archived",
    });
    mockLevelRepo.update.mockResolvedValue({ ...mockLevel, status: "archived" });

    const result = await academicLevelService.update("level-001", "inst-001", {
      status: "archived",
    }, actor);

    expect(result.status).toBe("archived");
  });
});

// ─── DELETE ─────────────────────────────────────────────────────────

describe("academicLevelService.delete", () => {
  it("delegates to repository.delete", async () => {
    mockLevelRepo.delete.mockResolvedValue(true);

    await academicLevelService.delete("level-001", "inst-001", actor);

    expect(mockLevelRepo.delete).toHaveBeenCalledWith(expect.anything(), "level-001", "inst-001");
  });

  it("throws AcademicLevelNotFoundError when not found", async () => {
    mockLevelRepo.delete.mockResolvedValue(false);

    await expect(
      academicLevelService.delete("level-missing", "inst-001", actor),
    ).rejects.toThrow(AcademicLevelNotFoundError);
  });
});
