import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { PERMISSION_KEYS, type PermissionKey } from "@education-template/shared";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useInstitutionSettings } from "@/features/institution-settings/institution-settings";
import { useLocalization } from "@/features/localization/use-localization";
import { LanguageSwitcher } from "@/features/localization/language-switcher";
import { useAuditLogs, flattenAuditLogEntries } from "@/features/audit-logs/use-audit-logs";
import { AuditLogDetailModal } from "@/features/audit-logs/AuditLogDetailModal";
import {
  auditActionLabel,
  auditEntityLabel,
  AUDIT_LOG_ACTIONS,
  AUDIT_LOG_RESOURCE_TYPES,
} from "@/features/audit-logs/audit-log-labels";
import { emptyAuditLogFilters, type AuditLogFilters } from "@/features/audit-logs/audit-log-keys";
import { InstitutionSettingsPage } from "@/features/institution-config/InstitutionSettingsPage";
import "./governance.css";

function PageHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }): React.JSX.Element {
  return <header className="gov-heading"><span className="gov-eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></header>;
}

function StatusMark({ tone = "good" }: { tone?: "good" | "quiet" }): React.JSX.Element {
  return <span aria-hidden="true" className={`gov-status-mark gov-status-${tone}`} />;
}

export function SecurityOverviewPage(): React.JSX.Element {
  const { t } = useTranslation("settings");
  const { isAuthenticated, supabaseUser } = useAuth();
  const { applicationUser, isLoading: meLoading } = useMeBootstrap(isAuthenticated);
  const authz = useAuthorization();
  const { selectedInstitution, isReady } = useInstitution();
  const loading = meLoading || authz.isLoading || !isReady;
  const status = applicationUser?.status;
  const roleLabels = authz.roles.map(role => role === "student"
    ? t("governance.role.student")
    : role === "teacher"
      ? t("governance.role.teacher")
      : role === "admin"
        ? t("governance.role.admin")
        : role);
  return <div className="gov-page">
    <PageHeading eyebrow={t("governance.eyebrow")} title={t("governance.securityTitle")} description={t("governance.securityIntro")} />
    {loading ? <div className="gov-skeleton" role="status" aria-label={t("loading")}><i/><i/><i/></div> :
      authz.isError ? <div className="gov-alert" role="alert"><p>{t("governance.authorizationError")}</p><button type="button" onClick={() => void authz.invalidateAuthorization()}>{t("retry")}</button></div> :
      <div className="gov-security-layout">
        <section className="gov-security-hero">
          <div className="gov-shield" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M24 4 39 10v11c0 10-6 17-15 23C15 38 9 31 9 21V10l15-6Z"/><path d="m17 23 5 5 10-11"/></svg></div>
          <div><span className="gov-eyebrow">{t("governance.currentAccount")}</span><h2>{applicationUser?.displayName || applicationUser?.email || supabaseUser?.email || t("governance.accountUnavailable")}</h2><p>{applicationUser?.email ?? supabaseUser?.email ?? "—"}</p></div>
          <span className="gov-readonly"><StatusMark />{t("governance.sourceBacked")}</span>
        </section>
        <section className="gov-facts" aria-label={t("governance.securityFacts")}>
          <article><span className="gov-fact-index">01</span><div><h3>{t("governance.accountStatus")}</h3><p>{status ? t(`governance.status.${status}`) : t("governance.identityUnknown")}</p></div><StatusMark tone={status === "active" ? "good" : "quiet"}/></article>
          <article><span className="gov-fact-index">02</span><div><h3>{t("governance.institutionScope")}</h3><p>{selectedInstitution?.name ?? t("governance.noInstitution")}</p></div><StatusMark tone={selectedInstitution ? "good" : "quiet"}/></article>
          <article><span className="gov-fact-index">03</span><div><h3>{t("governance.membership")}</h3><p>{authz.authorization ? t("governance.membershipResolved") : t("governance.membershipUnavailable")}</p></div><StatusMark tone={authz.authorization ? "good" : "quiet"}/></article>
          <article><span className="gov-fact-index">04</span><div><h3>{t("governance.roleCountLabel")}</h3><p><bdi dir="auto">{roleLabels.length ? roleLabels.join(" · ") : t("governance.noRoles")}</bdi></p></div><StatusMark tone={authz.roles.length ? "good" : "quiet"}/></article>
          <article><span className="gov-fact-index">05</span><div><h3>{t("governance.effectivePermissions")}</h3><p>{t("governance.permissionCount", { count: authz.permissions.size })}</p></div><StatusMark tone={authz.permissions.size ? "good" : "quiet"}/></article>
        </section>
        <div className="gov-security-links">
          {authz.can("audit.read") && <Link to="/admin/audit-logs">{t("governance.openAuditLog")}</Link>}
          {authz.can("users.manage") && <Link to="/admin/roles">{t("governance.openAccessOverview")}</Link>}
        </div>
        <aside className="gov-note"><span className="gov-note-icon" aria-hidden="true">i</span><p>{t("governance.securityScopeNote")}</p></aside>
      </div>}
  </div>;
}

export const GOVERNANCE_PERMISSION_GROUPS: { key: "users" | "institution" | "academics" | "learning" | "records"; values: PermissionKey[] }[] = [
  { key: "users", values: ["users.read", "users.manage", "memberships.read", "memberships.manage"] },
  { key: "institution", values: ["institutions.read", "institutions.manage", "audit.read", "support.cases.create", "support.cases.manage"] },
  { key: "academics", values: ["academics.read", "academics.manage", "attendance.read", "attendance.record", "timetable.read", "timetable.manage"] },
  { key: "learning", values: ["assignments.read", "assignments.manage", "assignments.submit", "assessments.read", "assessments.manage", "assessments.take", "content.read", "content.manage", "announcements.read", "announcements.manage"] },
  { key: "records", values: ["grades.read_own", "grades.read_authorized", "grades.manage", "notifications.read", "notifications.manage", "reports.read"] },
];

export function RolesPermissionsPage(): React.JSX.Element {
  const { t } = useTranslation("settings");
  const { roles, permissions, isLoading, isError, invalidateAuthorization } = useAuthorization();
  const [expanded, setExpanded] = useState<string | null>(null);
  const builtIn = new Set(["student", "teacher", "admin"]);
  const currentPermissions = useMemo(() => new Set(PERMISSION_KEYS.filter((permission) => permissions.has(permission))), [permissions]);
  return <div className="gov-page">
    <PageHeading eyebrow={t("governance.eyebrow")} title={t("governance.rolesTitle")} description={t("governance.rolesIntro")} />
    {isLoading ? <div className="gov-skeleton" role="status" aria-label={t("loading")}><i/><i/><i/></div> :
      isError ? <div className="gov-alert" role="alert"><p>{t("governance.authorizationError")}</p><button type="button" onClick={() => void invalidateAuthorization()}>{t("retry")}</button></div> :
      <>
        <div className="gov-scope-banner"><span className="gov-scope-icon" aria-hidden="true">◈</span><p>{t("governance.membershipOnly")}</p></div>
        <section className="gov-role-section" aria-labelledby="gov-current-roles">
          <div className="gov-section-head"><div><span className="gov-eyebrow">{t("governance.assignedHere")}</span><h2 id="gov-current-roles">{t("governance.roleCountLabel")}</h2></div><span className="gov-count">{roles.length}</span></div>
          {roles.length ? <div className="gov-role-list">{roles.map(role => {
            const label = role === "student"
              ? t("governance.role.student")
              : role === "teacher"
                ? t("governance.role.teacher")
                : role === "admin"
                  ? t("governance.role.admin")
                  : role;
            return <article className="gov-role-row" key={role}><span className="gov-role-mark" aria-hidden="true">{label.slice(0,1).toUpperCase()}</span><span className="gov-role-name"><strong><bdi dir="auto">{label}</bdi></strong><small>{builtIn.has(role) ? t("governance.builtInRole") : t("governance.assignedRole")}</small></span><span className="gov-role-chip">{t("governance.activeMembership")}</span></article>;
          })}</div> : <p className="gov-empty">{t("governance.noRoles")}</p>}
          <p className="gov-footnote">{t("governance.roleAssignmentNote")} <Link to="/admin/users">{t("governance.invitationFlow")}</Link></p>
        </section>
        <section className="gov-permission-section">
          <div className="gov-section-head"><div><span className="gov-eyebrow">{t("governance.canonicalCatalog")}</span><h2>{t("governance.effectivePermissions")}</h2></div><span className="gov-count">{currentPermissions.size}<small> / {PERMISSION_KEYS.length}</small></span></div>
          <p className="gov-section-copy">{t("governance.permissionIntro", { count: PERMISSION_KEYS.length })}</p>
          <div className="gov-permission-groups">{GOVERNANCE_PERMISSION_GROUPS.map(group => {
            const activeCount = group.values.filter(value => currentPermissions.has(value)).length;
            const isOpen = expanded === group.key;
            return <section className={`gov-permission-group${isOpen ? " is-open" : ""}`} key={group.key}>
              <button type="button" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : group.key)}>
                <span><strong>{t(`governance.group.${group.key}`)}</strong><small>{activeCount} / {group.values.length} {t("governance.enabled")}</small></span><span className="gov-group-count">{String(activeCount).padStart(2,"0")}<span aria-hidden="true">{isOpen ? "−" : "+"}</span></span>
              </button>
              {isOpen && <ul>{group.values.map(permission => <li key={permission} className={currentPermissions.has(permission) ? "is-granted" : ""}><span className="gov-perm-dot" aria-hidden="true"/><code dir="ltr">{permission}</code><span>{currentPermissions.has(permission) ? t("governance.granted") : t("governance.notGranted")}</span></li>)}</ul>}
            </section>;
          })}</div>
          <p className="gov-footnote">{t("governance.noRoleEditing")}</p>
        </section>
      </>}
  </div>;
}

function validUuid(value: string): boolean { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
function toIso(value: string, end: boolean): string { return value ? new Date(`${value}T${end ? "23:59:59.999" : "00:00:00.000"}Z`).toISOString() : ""; }
export function validateGovernanceAuditFilters(filters: AuditLogFilters): "invalidMembershipId" | "invalidDateRange" | null {
  if (filters.actorMembershipId.trim() && !validUuid(filters.actorMembershipId.trim())) return "invalidMembershipId";
  if (filters.from && filters.to && filters.from > filters.to) return "invalidDateRange";
  return null;
}

export function GovernanceAuditPage(): React.JSX.Element {
  const { t, i18n } = useTranslation(["audit-log", "settings"]);
  const { settings } = useInstitutionSettings();
  const [draft, setDraft] = useState<AuditLogFilters>(emptyAuditLogFilters);
  const [applied, setApplied] = useState<AuditLogFilters>(emptyAuditLogFilters);
  const [selected, setSelected] = useState<string | null>(null);
  const [validation, setValidation] = useState("");
  const queryFilters = useMemo(() => ({ ...applied, from: toIso(applied.from, false), to: toIso(applied.to, true) }), [applied]);
  const query = useAuditLogs(queryFilters);
  const entries = flattenAuditLogEntries(query.data);
  const apply = () => {
    const error = validateGovernanceAuditFilters(draft);
    if (error) { setValidation(t(`settings:governance.${error}`)); return; }
    setValidation(""); setApplied({ ...draft, actorMembershipId: draft.actorMembershipId.trim() });
  };
  const clear = () => { setDraft(emptyAuditLogFilters); setApplied(emptyAuditLogFilters); setValidation(""); };
  const stamp = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short", timeZone: settings.timezone }).format(date);
  };
  return <div className="gov-page gov-audit" data-testid="audit-log-page">
    <PageHeading eyebrow={t("settings:governance.eyebrow")} title={t("title")} description={t("subtitle")} />
    <section className="gov-audit-filter">
      <div className="gov-filter-heading"><div><span className="gov-eyebrow">{t("filters.title")}</span><h2>{t("settings:governance.auditFilters")}</h2></div><button type="button" className="gov-secondary" onClick={() => void query.refetch()}>{t("refresh")}</button></div>
      <div className="gov-filter-grid">
        <label>{t("filters.actorMembershipId")}<input value={draft.actorMembershipId} dir="ltr" autoComplete="off" onChange={e => setDraft({...draft, actorMembershipId:e.target.value})} /></label>
        <label>{t("filters.action")}<select value={draft.action} onChange={e => setDraft({...draft, action:e.target.value as AuditLogFilters["action"]})}><option value="">{t("filters.all")}</option>{AUDIT_LOG_ACTIONS.map(action=><option value={action} key={action}>{auditActionLabel(t,action)}</option>)}</select></label>
        <label>{t("filters.resourceType")}<select value={draft.resourceType} onChange={e => setDraft({...draft, resourceType:e.target.value as AuditLogFilters["resourceType"]})}><option value="">{t("filters.all")}</option>{AUDIT_LOG_RESOURCE_TYPES.map(resource=><option value={resource} key={resource}>{auditEntityLabel(t,resource)}</option>)}</select></label>
        <label>{t("filters.from")}<input type="date" value={draft.from} onChange={e => setDraft({...draft,from:e.target.value})} /></label>
        <label>{t("filters.to")}<input type="date" value={draft.to} onChange={e => setDraft({...draft,to:e.target.value})} /></label>
      </div>
      {validation && <p className="gov-validation" role="alert">{validation}</p>}
      <div className="gov-filter-actions flex-wrap"><button type="button" className="gov-primary" onClick={apply}>{t("filters.apply")}</button><button type="button" className="gov-secondary" onClick={clear}>{t("filters.clear")}</button></div>
      <p className="gov-audit-hint">{t("settings:governance.auditPageHint")}</p>
    </section>
    {query.isLoading && <div className="gov-skeleton gov-table-skeleton" role="status" aria-label={t("loading")}><span className="sr-only">{t("loading")}</span><i/><i/><i/><i/></div>}
    {query.isError && <div className="gov-alert" role="alert"><p>{t("error")}</p><button type="button" onClick={() => void query.refetch()}>{t("retry")}</button></div>}
    {!query.isLoading && !query.isError && entries.length === 0 && <div className="gov-empty-panel"><span aria-hidden="true">⌕</span><h2>{t("empty")}</h2><p>{t("settings:governance.auditEmptyHint")}</p></div>}
    {entries.length > 0 && <div className="gov-audit-table-wrap overflow-x-auto"><table className="gov-audit-table min-w-full" aria-label={t("title")}><thead><tr><th scope="col">{t("columns.actor")}</th><th scope="col">{t("columns.action")}</th><th scope="col">{t("columns.target")}</th><th scope="col">{t("columns.timestamp")}</th><th scope="col"><span className="sr-only">{t("columns.actions")}</span></th></tr></thead><tbody>{entries.map(entry=><tr key={entry.id} data-testid="audit-log-row"><td><bdi dir="auto">{entry.actorDisplayName ?? t("actor.unknown")}</bdi></td><td><span className="gov-event-mark" aria-hidden="true"/>{auditActionLabel(t,entry.action)}</td><td>{auditEntityLabel(t,entry.targetEntity)}{entry.targetLabel ? <> · <bdi dir="auto">{entry.targetLabel}</bdi></> : ""}</td><td><time dir="auto" dateTime={entry.createdAt}>{stamp(entry.createdAt)}</time></td><td><button type="button" className="gov-detail-button" onClick={() => setSelected(entry.id)}>{t("detail.view")}</button></td></tr>)}</tbody></table>
    </div>}
    {query.hasNextPage && <button type="button" className="gov-load-more" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>{query.isFetchingNextPage ? t("loading") : t("loadMore")}<span aria-hidden="true">↓</span></button>}
    {selected && <AuditLogDetailModal auditLogId={selected} onClose={() => setSelected(null)}/>}
  </div>;
}

export function InstitutionGovernanceSettingsPage(): React.JSX.Element {
  return <div className="gov-page gov-settings"><InstitutionSettingsPage /></div>;
}

export function AppearanceLanguagePage(): React.JSX.Element {
  const { t } = useTranslation("settings");
  const { locale } = useLocalization();
  const { settings } = useInstitutionSettings();
  const supported = settings.supportedLocales;
  return <div className="gov-page gov-appearance">
    <PageHeading eyebrow={t("governance.personalEyebrow")} title={t("governance.appearanceTitle")} description={t("governance.appearanceIntro")} />
    <section className="gov-appearance-panel">
      <div className="gov-appearance-language">
        <div><span className="gov-eyebrow">{t("governance.language")}</span><h2>{locale === "ar" ? t("localeAr") : t("localeEn")}</h2><p>{t("governance.languageDescription")}</p></div>
        <div className="gov-language-control"><span className="gov-language-code" aria-hidden="true">{locale.toUpperCase()}</span><LanguageSwitcher /></div>
      </div>
      <div className="gov-available-languages"><span>{t("governance.availableLanguages")}</span><div>{(["en","ar"] as const).map(code=><span className={`gov-language-pill${supported.includes(code) ? " is-available" : ""}`} key={code}><StatusMark tone={supported.includes(code) ? "good" : "quiet"}/>{code === "en" ? t("localeEn") : t("localeAr")}{!supported.includes(code) && <small>{t("governance.notOffered")}</small>}</span>)}</div></div>
      <aside className="gov-note"><span className="gov-note-icon" aria-hidden="true">i</span><p>{t("governance.appearanceNote")}</p></aside>
    </section>
  </div>;
}
