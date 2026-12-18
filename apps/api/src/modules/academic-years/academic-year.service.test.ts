import { describe, it, expect, vi, beforeEach } from "vitest";
import { academicYearService } from "./academic-year.service.js";
import { academicYearRepository } from "./academic-year.repository.js";
import {
  AcademicYearNotFoundError,
  BadRequestError,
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
    for: vi.fn().mockReturnThis(),
    then: vi.fn((resolve) => resolve([])),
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

vi.mock("./academic-year.repository.js", () => ({
  academicYearRepository: {
    listForInstitution: vi.fn(),
    findByIdForInstitution: vi.fn(),
    findByIdForInstitutionForUpdate: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockRepository = vi.mocked(academicYearRepository);

const mockRecord = {
  id: "ay-001",
  institutionId: "inst-001",
  name: "2025-2026",
  startDate: "2025-09-01",
  endDate: "2026-06-30",
  status: "active" as const,
  lifecycleStatus: "upcoming" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("academicYearService.listAcademicYears", () => {
  it("delegates to repository.listForInstitution", async () => {
    mockRepository.listForInstitution.mockResolvedValue([mockRecord]);

    const result = await academicYearService.listAcademicYears("inst-001");

    expect(mockRepository.listForInstitution).toHaveBeenCalledWith(expect.anything(), "inst-001");
    expect(result).toEqual([mockRecord]);
  });
});

describe("academicYearService.getAcademicYear", () => {
  it("returns the record when found", async () => {
    mockRepository.findByIdForInstitution.mockResolvedValue(mockRecord);

    const result = await academicYearService.getAcademicYear("ay-001", "inst-001");

    expect(mockRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "ay-001", "inst-001");
    expect(result).toEqual(mockRecord);
  });

  it("throws AcademicYearNotFoundError when not found", async () => {
    mockRepository.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      academicYearService.getAcademicYear("ay-missing", "inst-001"),
    ).rejects.toThrow(AcademicYearNotFoundError);
  });
});

describe("academicYearService.createAcademicYear", () => {
  it("merges institutionId and delegates to repository.create", async () => {
    mockRepository.create.mockResolvedValue(mockRecord);

    const result = await academicYearService.createAcademicYear(
      { name: "2025-2026", start_date: "2025-09-01", end_date: "2026-06-30", status: "active" },
      "inst-001",
      actor,
    );

    expect(mockRepository.create).toHaveBeenCalledWith(expect.anything(), {
      name: "2025-2026",
      start_date: "2025-09-01",
      end_date: "2026-06-30",
      status: "active",
      institution_id: "inst-001",
    });
    expect(result).toEqual(mockRecord);
  });

  it("rejects a date range with no duration before writing", async () => {
    await expect(
      academicYearService.createAcademicYear(
        { name: "2025-2026", start_date: "2025-09-01", end_date: "2025-09-01", status: "active" },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(BadRequestError);
    expect(mockRepository.create).not.toHaveBeenCalled();
  });
});

describe("academicYearService.updateAcademicYear", () => {
  it("delegates to repository.update", async () => {
    mockRepository.findByIdForInstitutionForUpdate.mockResolvedValue(mockRecord);
    mockRepository.update.mockResolvedValue("ay-001");
    mockRepository.findByIdForInstitution.mockResolvedValue(mockRecord);

    const result = await academicYearService.updateAcademicYear("ay-001", "inst-001", {
      name: "2025-2026 Updated",
    }, actor);

    expect(mockRepository.update).toHaveBeenCalledWith(expect.anything(), "ay-001", "inst-001", {
      name: "2025-2026 Updated",
    });
    expect(result).toEqual(mockRecord);
  });

  it("throws AcademicYearNotFoundError when not found", async () => {
    mockRepository.findByIdForInstitutionForUpdate.mockResolvedValue(null);

    await expect(
      academicYearService.updateAcademicYear("ay-missing", "inst-001", { name: "Updated" }, actor),
    ).rejects.toThrow(AcademicYearNotFoundError);
  });

  it("rejects archiving the current year before updating", async () => {
    mockRepository.findByIdForInstitutionForUpdate.mockResolvedValue({
      ...mockRecord,
      lifecycleStatus: "current",
    });

    await expect(
      academicYearService.updateAcademicYear("ay-001", "inst-001", { status: "archived" }, actor),
    ).rejects.toThrow(ConflictError);
    expect(mockRepository.update).not.toHaveBeenCalled();
  });

  it("rejects a reversed effective date range", async () => {
    mockRepository.findByIdForInstitutionForUpdate.mockResolvedValue(mockRecord);

    await expect(
      academicYearService.updateAcademicYear(
        "ay-001",
        "inst-001",
        { end_date: "2025-08-31" },
        actor,
      ),
    ).rejects.toThrow(BadRequestError);
    expect(mockRepository.update).not.toHaveBeenCalled();
  });
});

describe("academicYearService.deleteAcademicYear", () => {
  it("delegates to repository.delete", async () => {
    mockRepository.findByIdForInstitutionForUpdate.mockResolvedValue(mockRecord);
    mockRepository.delete.mockResolvedValue(true);

    await academicYearService.deleteAcademicYear("ay-001", "inst-001", actor);

    expect(mockRepository.delete).toHaveBeenCalledWith(expect.anything(), "ay-001", "inst-001");
  });

  it("throws AcademicYearNotFoundError when not found", async () => {
    mockRepository.findByIdForInstitutionForUpdate.mockResolvedValue(null);

    await expect(
      academicYearService.deleteAcademicYear("ay-missing", "inst-001", actor),
    ).rejects.toThrow(AcademicYearNotFoundError);
  });
});
