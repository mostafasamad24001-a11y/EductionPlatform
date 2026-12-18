import { useTimetableReadGate } from "./timetable-gate";

/**
 * Manage-scope timetable gate — what the write (management) layer may do.
 *
 * Built ON TOP of the canonical read gate. `ready` is true only when the
 * underlying read gate is fully enabled (identity + tenant + membership +
 * authorization loaded/errored + timetable.read) AND the caller has
 * timetable.manage (`canManage`).
 *
 * This is UX awareness only — the backend enforces a gate on EVERY mutation
 * and discovery request. `ready` being false means the write surface is
 * hidden/disabled and NO mutation or discovery call may be issued.
 */
export interface TimetableManageGate {
  institutionId: string | null;
  institutionMembershipId: string | null;
  applicationUserId: string | null;
  /** Backend full same-tenant scope flag (read gate compute). */
  manageScope: boolean;
  /** Underlying read gate fully enabled (read foundation on). */
  enabled: boolean;
  /** Caller holds timetable.manage permission. */
  canManage: boolean;
  /** enabled && canManage — the ONLY state that may issue writes/discovery. */
  ready: boolean;
}

export function useTimetableManageGate(): TimetableManageGate {
  const gate = useTimetableReadGate();
  const canManage = gate.enabled && gate.manageScope;
  return {
    institutionId: gate.institutionId,
    institutionMembershipId: gate.institutionMembershipId,
    applicationUserId: gate.applicationUserId,
    manageScope: gate.manageScope,
    enabled: gate.enabled,
    canManage,
    ready: gate.enabled && canManage,
  };
}
