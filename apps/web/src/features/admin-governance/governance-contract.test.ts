import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PERMISSION_KEYS } from "@education-template/shared";
import { emptyAuditLogFilters } from "@/features/audit-logs/audit-log-keys";
import { GOVERNANCE_PERMISSION_GROUPS, validateGovernanceAuditFilters } from "./governance-pages";

describe("Batch 12 governance contracts", () => {
  it("renders exactly the canonical permission catalog without inventing keys", () => {
    const grouped = GOVERNANCE_PERMISSION_GROUPS.flatMap((group) => group.values);
    expect(grouped).toHaveLength(31);
    expect(new Set(grouped).size).toBe(31);
    expect(new Set(grouped)).toEqual(new Set(PERMISSION_KEYS));
  });

  it("validates only the server-supported membership and date filters", () => {
    expect(validateGovernanceAuditFilters(emptyAuditLogFilters)).toBeNull();
    expect(validateGovernanceAuditFilters({
      ...emptyAuditLogFilters,
      actorMembershipId: "not-a-uuid",
    })).toBe("invalidMembershipId");
    expect(validateGovernanceAuditFilters({
      ...emptyAuditLogFilters,
      actorMembershipId: "33333333-3333-4333-8333-333333333333",
    })).toBeNull();
    expect(validateGovernanceAuditFilters({
      ...emptyAuditLogFilters,
      from: "2026-05-02",
      to: "2026-05-01",
    })).toBe("invalidDateRange");
  });

  it("uses the canonical guard requirements and keeps preference settings separate", () => {
    const app = readFileSync("src/app/App.tsx", "utf8");
    expect(app).toMatch(/path="admin\/security"[\s\S]*?permission="institutions\.manage"/);
    expect(app).toMatch(/path="admin\/roles"[\s\S]*?permission="users\.manage"/);
    expect(app).toMatch(/path="admin\/audit-logs"[\s\S]*?permission="audit\.read"/);
    expect(app).toMatch(/path="preferences\/appearance" element={<AppearanceLanguagePage \/>}/);
  });

  it("preserves the existing institution settings editor and language persistence component", () => {
    const page = readFileSync("src/features/admin-governance/governance-pages.tsx", "utf8");
    expect(page).toContain("<InstitutionSettingsPage />");
    expect(page).toContain("<LanguageSwitcher />");
    expect(page).not.toMatch(/Dark mode|System mode|backup|restore/i);
  });
});
