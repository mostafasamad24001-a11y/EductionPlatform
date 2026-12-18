import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ScheduledSessionForm } from "./ScheduledSessionForm";
import type { ScheduledSessionResponse, TeacherDiscoveryItem } from "@education-template/shared";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";

const state = vi.hoisted(() => ({
  eligibility: "resolved" as "pending" | "resolved" | "error",
  eligible: [] as TeacherDiscoveryItem[],
  browse: [] as TeacherDiscoveryItem[],
  refetch: vi.fn(),
  update: vi.fn(),
}));

vi.mock("./use-timetable-discovery", () => ({
  useTeacherEligibility: () => ({
    data: state.eligibility === "resolved" ? { teachers: state.eligible } : undefined,
    isError: state.eligibility === "error",
    refetch: state.refetch,
  }),
  useTeacherBrowse: () => ({
    data: { pages: [{ teachers: state.browse, limit: 100, offset: 0, hasMore: false }] },
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  }),
  flattenTeacherPages: (pages: Array<{ teachers: TeacherDiscoveryItem[] }> | undefined) =>
    pages?.flatMap((page) => page.teachers) ?? [],
  useOfferingDiscovery: () => ({
    data: { pages: [] }, isPending: false, isError: false, hasNextPage: false,
  }),
}));

vi.mock("./use-scheduled-session-mutations", () => ({
  useScheduledSessionMutations: () => ({
    createSession: { mutateAsync: vi.fn(), isPending: false, error: null },
    updateSession: { mutateAsync: state.update, isPending: false, error: null },
  }),
}));
vi.mock("./RoomSelector", () => ({ RoomSelector: () => <div aria-label="Room selector" /> }));
vi.mock("./ScheduledSessionClassificationFields", () => ({
  ScheduledSessionClassificationFields: () => <div aria-label="Classification fields" />,
}));

const teacher = (membershipId: string, displayName: string): TeacherDiscoveryItem => ({
  membershipId,
  displayName,
  avatarUrl: null,
});

function session(): ScheduledSessionResponse {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    institutionId: "22222222-2222-4222-8222-222222222222",
    subjectOfferingId: "33333333-3333-4333-8333-333333333333",
    date: "2026-09-01",
    startTime: "09:00",
    endTime: "10:00",
    roomId: null,
    room: null,
    sessionTypeId: null,
    sessionType: null,
    recurrenceOrigin: null,
    location: "Room 1",
    notes: "Original",
    status: "scheduled",
    subject: { id: "44444444-4444-4444-8444-444444444444", code: "M", name: "Math" },
    cohort: { id: "55555555-5555-4555-8555-555555555555", name: "Cohort A" },
    term: { id: "66666666-6666-4666-8666-666666666666", name: "Term 1" },
    academicYear: { id: "77777777-7777-4777-8777-777777777777", name: "2026" },
    teachers: [teacher(A, "Ada")],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function renderForm() {
  return render(
    <ScheduledSessionForm
      mode="edit"
      session={session()}
      anchorDate="2026-09-01"
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />,
  );
}

function changeNotes(value: string) {
  const notes = document.querySelector("textarea");
  if (!notes) throw new Error("notes textarea missing");
  fireEvent.change(notes, { target: { value } });
}

describe("ScheduledSessionForm historical eligibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.eligibility = "resolved";
    state.eligible = [teacher(A, "Ada")];
    state.browse = [teacher(B, "Grace")];
    state.update.mockResolvedValue({});
  });

  it("A: exact resolver marks an original teacher CURRENT even when browse omits it", () => {
    renderForm();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.queryByText("Historical")).toBeNull();
  });

  it("B: successful exact omission labels the original teacher Historical", () => {
    state.eligible = [];
    renderForm();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByText("Historical")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(A.slice(0, 8));
  });

  it("pending eligibility preserves identity, shows no Historical, and disables assignment controls", () => {
    state.eligibility = "pending";
    renderForm();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.queryByText("Historical")).toBeNull();
    expect(screen.getByText("Checking current teacher eligibility…")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: /teachers/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove Ada" })).toBeDisabled();
  });

  it("C: unchanged historical set is omitted from a metadata PATCH", async () => {
    state.eligible = [];
    renderForm();
    changeNotes("Updated metadata");
    await userEvent.setup().click(screen.getByRole("button", { name: "Save changes" }));
    expect(state.update).toHaveBeenCalledWith({
      id: session().id,
      input: { notes: "Updated metadata" },
    });
  });

  it("D: dirty set retaining a historical teacher is blocked with ZERO PATCH", async () => {
    state.eligible = [];
    renderForm();
    await userEvent.setup().click(screen.getByRole("checkbox", { name: "Grace" }));
    await userEvent.setup().click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Remove historical teachers");
    expect(state.update).not.toHaveBeenCalled();
  });

  it("E: removing historical and selecting current sends the complete final set", async () => {
    state.eligible = [];
    renderForm();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Remove Ada" }));
    await user.click(screen.getByRole("checkbox", { name: "Grace" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(state.update).toHaveBeenCalledWith({
      id: session().id,
      input: { teacherMembershipIds: [B] },
    });
  });

  it("F: changing then restoring the original set omits teachers from metadata PATCH", async () => {
    renderForm();
    const user = userEvent.setup();
    const grace = screen.getByRole("checkbox", { name: "Grace" });
    await user.click(grace);
    await user.click(grace);
    changeNotes("Restored");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(state.update).toHaveBeenCalledWith({
      id: session().id,
      input: { notes: "Restored" },
    });
  });

  it("G: eligibility error shows no Historical, disables teachers, retries, and allows metadata-only PATCH", async () => {
    state.eligibility = "error";
    renderForm();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.queryByText("Historical")).toBeNull();
    expect(screen.getByRole("searchbox", { name: /teachers/i })).toBeDisabled();
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry" }));
    expect(state.refetch).toHaveBeenCalledTimes(1);
    changeNotes("Error-safe metadata");
    await userEvent.setup().click(screen.getByRole("button", { name: "Save changes" }));
    expect(state.update).toHaveBeenCalledWith({
      id: session().id,
      input: { notes: "Error-safe metadata" },
    });
  });

  it("no-change edit disables Save and cannot issue PATCH", async () => {
    renderForm();
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save).toBeDisabled();
    await userEvent.setup().click(save);
    expect(state.update).not.toHaveBeenCalled();
  });
});
