import { describe, it, expect, vi, beforeEach } from "vitest";
import { subjectService } from "./subject.service.js";
import { subjectRepository } from "./subject.repository.js";
import {
  SubjectNotFoundError,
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

vi.mock("./subject.repository.js", () => ({
  subjectRepository: {
    listForInstitution: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockRepository = vi.mocked(subjectRepository);

const mockRecord = {
  id: "subj-001",
  institutionId: "inst-001",
  code: "MATH101",
  name: "Introduction to Mathematics",
  description: "Basic math concepts",
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("subjectService.list", () => {
  it("delegates to repository.listForInstitution", async () => {
    mockRepository.listForInstitution.mockResolvedValue([mockRecord]);

    const result = await subjectService.list("inst-001");

    expect(mockRepository.listForInstitution).toHaveBeenCalledWith(expect.anything(), "inst-001");
    expect(result).toEqual([mockRecord]);
  });
});

describe("subjectService.get", () => {
  it("returns the record when found", async () => {
    mockRepository.findByIdForInstitution.mockResolvedValue(mockRecord);

    const result = await subjectService.get("subj-001", "inst-001");

    expect(mockRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "subj-001", "inst-001");
    expect(result).toEqual(mockRecord);
  });

  it("throws SubjectNotFoundError when not found", async () => {
    mockRepository.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      subjectService.get("subj-missing", "inst-001"),
    ).rejects.toThrow(SubjectNotFoundError);
  });
});

describe("subjectService.create", () => {
  it("maps request to NewSubject and delegates to repository.create", async () => {
    mockRepository.create.mockResolvedValue(mockRecord);

    const result = await subjectService.create(
      { code: "MATH101", name: "Introduction to Mathematics", description: "Basic math concepts" },
      "inst-001",
      actor,
    );

    expect(mockRepository.create).toHaveBeenCalledWith(expect.anything(), {
      institution_id: "inst-001",
      code: "MATH101",
      name: "Introduction to Mathematics",
      description: "Basic math concepts",
      status: "active",
    });
    expect(result).toEqual(mockRecord);
  });

  it("defaults code, description, and status when not provided", async () => {
    mockRepository.create.mockResolvedValue(mockRecord);

    await subjectService.create({ name: "Introduction to Mathematics" }, "inst-001", actor);

    expect(mockRepository.create).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ code: null, description: null, status: "active" }),
    );
  });
});

describe("subjectService.update", () => {
  it("builds updateData from defined fields and delegates to repository.update", async () => {
    mockRepository.update.mockResolvedValue(mockRecord);

    const result = await subjectService.update("subj-001", "inst-001", {
      name: "Introduction to Mathematics Updated",
      status: "archived",
    }, actor);

    expect(mockRepository.update).toHaveBeenCalledWith(expect.anything(), "subj-001", "inst-001", {
      name: "Introduction to Mathematics Updated",
      status: "archived",
    });
    expect(result).toEqual(mockRecord);
  });

  it("throws SubjectNotFoundError when not found", async () => {
    mockRepository.update.mockResolvedValue(null);

    await expect(
      subjectService.update("subj-missing", "inst-001", { name: "Updated" }, actor),
    ).rejects.toThrow(SubjectNotFoundError);
  });
});

describe("subjectService.delete", () => {
  it("delegates to repository.delete", async () => {
    mockRepository.delete.mockResolvedValue(true);

    await subjectService.delete("subj-001", "inst-001", actor);

    expect(mockRepository.delete).toHaveBeenCalledWith(expect.anything(), "subj-001", "inst-001");
  });

  it("throws SubjectNotFoundError when not found", async () => {
    mockRepository.delete.mockResolvedValue(false);

    await expect(
      subjectService.delete("subj-missing", "inst-001", actor),
    ).rejects.toThrow(SubjectNotFoundError);
  });
});
