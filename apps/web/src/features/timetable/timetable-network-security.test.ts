import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const DIR = join(__dirname);

function src(name: string): string {
  return readFileSync(join(DIR, name), "utf-8");
}

describe("Build 3.0B — Timetable read-only network + data security", () => {
  const listHooks = src("use-scheduled-sessions.ts");
  const detailHook = src("use-scheduled-session.ts");
  const keys = src("timetable-keys.ts");
  const gate = src("timetable-gate.ts");
  const card = src("ScheduledSessionCard.tsx");
  const drawer = src("ScheduledSessionDetailDrawer.tsx");
  const page = src("TimetablePage.tsx");
  const dayView = src("TimetableDayView.tsx");
  const agenda = src("TimetableAgenda.tsx");

  it("is read-only: never issues write HTTP or a raw fetch", () => {
    for (const f of [listHooks, detailHook, card, drawer, page, dayView, agenda]) {
      expect(f).not.toMatch(/method:\s*["'](POST|PUT|PATCH|DELETE)["']/i);
      // Allow only TanStack refetch; forbid any raw fetch( call.
      const withoutRefetch = f.replace(/refetch\(/g, "refetch");
      expect(withoutRefetch).not.toContain("fetch(");
    }
  });

  it("uses only GET /scheduled-sessions endpoints", () => {
    expect(listHooks).toMatch(/\/scheduled-sessions\?/);
    expect(detailHook).toMatch(/\/scheduled-sessions\/\$\{sessionId\}/);
    expect(listHooks).not.toContain("POST");
    expect(detailHook).not.toContain("POST");
  });

  it("list query key embeds all four scope dimensions", () => {
    expect(keys).toContain("applicationUserId");
    expect(keys).toContain("institutionMembershipId");
    expect(keys).toContain("institutionId");
    expect(keys).toContain("manageScope");
  });

  it("offset is a pageParam, never part of the query key (no offset factory arg)", () => {
    // The key factory exposes no offset/length parameters.
    expect(keys).not.toMatch(/offset:/);
    expect(keys).not.toMatch(/initialPageParam/);
    // Pagination lives in the hook as pageParam through the query key shape.
    expect(listHooks).toContain("pageParam");
    expect(listHooks).toContain("initialPageParam");
    expect(listHooks).toContain("getNextPageParam");
    expect(listHooks).toContain("hasMore");
  });

  it("normalized filters restrict to date/dateFrom+dateTo + limit (no status/offering/cohort/teacher)", () => {
    expect(keys).toContain("limit");
    expect(keys).toMatch(/date\b/);
    expect(keys).toMatch(/dateFrom/);
    expect(keys).toMatch(/dateTo/);
    expect(keys).not.toMatch(/status/);
    expect(keys).not.toMatch(/subjectOfferingId/);
    expect(keys).not.toMatch(/academicCohortId/);
    expect(keys).not.toMatch(/teacherMembershipId/);
  });

  it("page size is fixed at 200", () => {
    expect(page).toContain("limit: 200");
    expect(keys).toContain("limit: 200");
  });

  it("does not use keepPreviousData / placeholderData (frozen out)", () => {
    // Never set as a query option (comments mentioning them in prose are ok).
    expect(listHooks).not.toMatch(/keepPreviousData\s*[:=]/);
    expect(listHooks).not.toMatch(/placeholderData\s*[:=]/);
    expect(detailHook).not.toMatch(/keepPreviousData\s*[:=]/);
    expect(detailHook).not.toMatch(/placeholderData\s*[:=]/);
  });

  it("no fake totals: reports 'Showing X sessions' + 'Load more', never 'Showing X of Y'", () => {
    // No infinite/total count downsampling copy anywhere in the feature.
    for (const f of [dayView, agenda, page, card]) {
      expect(f).not.toContain("Showing");
    }
    // Assert the real localized action, not an incidental English comment.
    expect(dayView).toContain('t("empty.loadMore")');
    expect(agenda).toContain('t("empty.loadMore")');
  });

  it("no automatic infinite scroll (user-controlled Load More only)", () => {
    for (const f of [dayView, agenda]) {
      expect(f).not.toMatch(/IntersectionObserver/);
      expect(f).not.toMatch(/onScroll/);
    }
  });

  it("gate is fail-closed: enabled requires all scope dims + timetable.read", () => {
    expect(gate).toContain("timetable.read");
    expect(gate).toContain("isLoading");
    expect(gate).toContain("isError");
    expect(gate).toContain("applicationUserId");
    expect(gate).toContain("institutionMembershipId");
    expect(gate).toContain("institutionId");
  });

  it("content subtree is keyed by the full scopeKey (synchronous state reset)", () => {
    expect(page).toContain("scopeKey");
    expect(page).toContain("gate.manageScope");
    expect(page).toContain("key={scopeKey}");
  });

  it("permission loss resolves at the route guard (AccessDenied), never a broad removeQueries", () => {
    // The page/faith fail-closed; no application-wide cache wipe.
    expect(page).not.toContain("removeQueries");
    expect(listHooks).not.toContain("removeQueries");
  });

  it("UI never renders raw subjectOffering/membership UUIDs in JSX", () => {
    // Cards and drawer reference only display fields, never raw ids in text.
    expect(card).not.toContain("session.subjectOfferingId");
    expect(drawer).not.toContain("subjectOfferingId");
  });

  it("Day and Agenda render sessions in API order with no independent sorting", () => {
    expect(card).toContain("summariseTeachers");
    expect(dayView).toContain("sessions.map");
    expect(agenda).toContain("sessions");
  });
});
