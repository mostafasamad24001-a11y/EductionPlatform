import { describe, it, expect, vi, beforeEach } from "vitest";
import { academicProgramService } from "./academic-program.service.js";
import { academicProgramRepository } from "./academic-program.repository.js";
import { AcademicProgramNotFoundError } from "../../lib/errors/app-errors.js";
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

vi.mock("./academic-program.repository.js", () => ({
  academicProgramRepository: {
    listForInstitution: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockRepository = vi.mocked(academicProgramRepository);

const mockRecord = {
  id: "prog-001",
  institutionId: "inst-001",
  code: "CS",
  name: "Computer Science",
  description: "Bachelor of Computer Science",
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("academicProgramService.listAcademicPrograms", () => {
  it("delegates to repository.listForInstitution", async () => {
    mockRepository.listForInstitution.mockResolvedValue([mockRecord]);

    const result = await academicProgramService.listAcademicPrograms("inst-001");

    expect(mockRepository.listForInstitution).toHaveBeenCalledWith(expect.anything(), "inst-001");
    expect(result).toEqual([mockRecord]);
  });
});

describe("academicProgramService.getAcademicProgram", () => {
  it("returns the record when found", async () => {
    mockRepository.findByIdForInstitution.mockResolvedValue(mockRecord);

    const result = await academicProgramService.getAcademicProgram("prog-001", "inst-001");

    expect(mockRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "prog-001", "inst-001");
    expect(result).toEqual(mockRecord);
  });

  it("throws AcademicProgramNotFoundError when not found", async () => {
    mockRepository.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicProgramService.getAcademicProgram("prog-missing", "inst-001"),
    ).rejects.toThrow(AcademicProgramNotFoundError);
  });
});

describe("academicProgramService.createAcademicProgram", () => {
  it("maps data with defaults and delegates to repository.create", async () => {
    mockRepository.create.mockResolvedValue(mockRecord);

    const result = await academicProgramService.createAcademicProgram(
      { code: "CS", name: "Computer Science", description: "Bachelor of Computer Science" },
      "inst-001",
      actor,
    );

    expect(mockRepository.create).toHaveBeenCalledWith(expect.anything(), {
      institution_id: "inst-001",
      code: "CS",
      name: "Computer Science",
      description: "Bachelor of Computer Science",
      status: "active",
    });
    expect(result).toEqual(mockRecord);
  });

  it("defaults code and description to null when not provided", async () => {
    mockRepository.create.mockResolvedValue(mockRecord);

    await academicProgramService.createAcademicProgram(
      { name: "Computer Science" },
      "inst-001",
      actor,
    );

    expect(mockRepository.create).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ code: null, description: null, status: "active" }),
    );
  });
});

describe("academicProgramService.updateAcademicProgram", () => {
  it("delegates to repository.update", async () => {
    mockRepository.update.mockResolvedValue(mockRecord);

    const result = await academicProgramService.updateAcademicProgram("prog-001", "inst-001", {
      name: "Computer Science Updated",
    }, actor);

    expect(mockRepository.update).toHaveBeenCalledWith(expect.anything(), "prog-001", "inst-001", {
      name: "Computer Science Updated",
    });
    expect(result).toEqual(mockRecord);
  });

  it("throws AcademicProgramNotFoundError when not found", async () => {
    mockRepository.update.mockResolvedValue(null);

    await expect(
      academicProgramService.updateAcademicProgram("prog-missing", "inst-001", { name: "Updated" }, actor),
    ).rejects.toThrow(AcademicProgramNotFoundError);
  });
});

describe("academicProgramService.deleteAcademicProgram", () => {
  it("delegates to repository.delete", async () => {
    mockRepository.delete.mockResolvedValue(true);

    const result = await academicProgramService.deleteAcademicProgram("prog-001", "inst-001", actor);

    expect(mockRepository.delete).toHaveBeenCalledWith(expect.anything(), "prog-001", "inst-001");
    expect(result).toBe(true);
  });

  it("throws AcademicProgramNotFoundError when not found", async () => {
    mockRepository.delete.mockResolvedValue(false);

    await expect(
      academicProgramService.deleteAcademicProgram("prog-missing", "inst-001", actor),
    ).rejects.toThrow(AcademicProgramNotFoundError);
  });
});
