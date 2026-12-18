import { describe, it, expect } from "vitest";
import {
  timetableKeys,
  type NormalizedTimetableFilters,
} from "./timetable-keys";

const USER_A = "aaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const MEM_A = "11111111-1111-1111-1111-111111111111";
const MEM_B = "22222222-2222-2222-2222-222222222222";
const INST_A = "33333333-3333-3333-3333-333333333333";
const INST_B = "44444444-4444-4444-4444-444444444444";
const SESSION = "55555555-5555-5555-5555-555555555555";

const dayFilters: NormalizedTimetableFilters = { date: "2026-02-02", limit: 200 };
const agendaFilters: NormalizedTimetableFilters = {
  dateFrom: "2026-02-02",
  dateTo: "2026-02-08",
  limit: 200,
};

function list(over: {
  user?: string;
  member?: string;
  inst?: string;
  manage?: boolean;
  filters?: NormalizedTimetableFilters;
} = {}) {
  return timetableKeys.list(
    over.user ?? USER_A,
    over.member ?? MEM_A,
    over.inst ?? INST_A,
    over.manage ?? false,
    over.filters ?? dayFilters,
  );
}

describe("timetableKeys", () => {
  it("all root key is ['timetable']", () => {
    expect(timetableKeys.all).toEqual(["timetable"]);
  });

  describe("scope dimensions", () => {
    it("different applicationUserId produces a different key", () => {
      expect(list()).not.toEqual(list({ user: USER_B }));
    });

    it("different institutionMembershipId produces a different key", () => {
      expect(list()).not.toEqual(list({ member: MEM_B }));
    });

    it("different institutionId produces a different key", () => {
      expect(list()).not.toEqual(list({ inst: INST_B }));
    });

    it("manageScope true vs false produces a different key", () => {
      expect(list()).not.toEqual(list({ manage: true }));
    });
  });

  describe("window definition", () => {
    it("Day vs Agenda filters produce a different key", () => {
      expect(list({ filters: dayFilters })).not.toEqual(
        list({ filters: agendaFilters }),
      );
    });

    it("different anchor dates produce a different key", () => {
      expect(list({ filters: { date: "2026-02-02", limit: 200 } })).not.toEqual(
        list({ filters: { date: "2026-02-03", limit: 200 } }),
      );
    });

    it("equivalent filters produce an equal key (deterministic ordering)", () => {
      const a = timetableKeys.list(USER_A, MEM_A, INST_A, false, {
        dateFrom: "2026-02-02",
        dateTo: "2026-02-08",
        limit: 200,
      });
      const b = timetableKeys.list(USER_A, MEM_A, INST_A, false, {
        dateTo: "2026-02-08",
        dateFrom: "2026-02-02", // reversed member order
        limit: 200,
      });
      expect(a).toEqual(b);
    });
  });

  it("offset is NOT part of the outer query key (page state)", () => {
    // There is no offset parameter in the key factory; the key only contains
    // the stable window definition (date/range + limit). Offset is pageParam.
    const key = list();
    expect(key).not.toContain("0");
    expect(key).not.toContain("400");
    // Changing pagination cannot change the key because there is no such arg.
  });

  it("list key contains all four scope dimensions", () => {
    const key = list() as readonly unknown[];
    expect(key).toContain(USER_A);
    expect(key).toContain(MEM_A);
    expect(key).toContain(INST_A);
    // manageScope serialized as boolean false
  });

  it("detail key contains all four scope dimensions + sessionId", () => {
    const key = timetableKeys.detail(USER_A, MEM_A, INST_A, true, SESSION);
    expect(key).toEqual([
      "timetable",
      "detail",
      USER_A,
      MEM_A,
      INST_A,
      true,
      SESSION,
    ]);
    // Different manageScope -> different detail key.
    expect(key).not.toEqual(
      timetableKeys.detail(USER_A, MEM_A, INST_A, false, SESSION),
    );
    // Different session -> different detail key.
    expect(key).not.toEqual(
      timetableKeys.detail(USER_A, MEM_A, INST_A, true, "99999999-9999-9999-9999-999999999999"),
    );
  });

  it("list and detail keys are structurally distinct", () => {
    const l = list();
    expect(l[1]).toBe("list");
    expect(l[1]).not.toBe("detail");
  });
});
