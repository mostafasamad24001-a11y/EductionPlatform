import type {
  InstitutionFeatureFlag,
  PermissionKey,
} from "@education-template/shared";

export type NavigationGroupId =
  | "workspace"
  | "academic"
  | "administration"
  | "platform";

export type MobileNavigationSlot = "home" | "schedule" | "work" | "grades";

export type NavigationLabelKey =
  | "workspace"
  | "institutionAdmin"
  | "academic"
  | "platformAdmin"
  | "dashboard"
  | "assignments"
  | "assessments"
  | "grades"
  | "timetable"
  | "calendar"
  | "myAttendance"
  | "academicProfile"
  | "notifications"
  | "announcements"
  | "content"
  | "reports"
  | "support"
  | "overview"
  | "years"
  | "programs"
  | "cohorts"
  | "subjects"
  | "offerings"
  | "participation"
  | "users"
  | "auditLogs"
  | "settings"
  | "supportQueue"
  | "platformOverview"
  | "platformAdministrators"
  | "platformInstitutions"
  | "platformUsers"
  | "security"
  | "rolesPermissions"
  | "appearance";

type NavigationTarget = {
  readonly to: string;
  readonly allOf?: readonly PermissionKey[];
};

type NavigationDefinition = {
  readonly id: string;
  readonly labelKey: NavigationLabelKey;
  readonly group: NavigationGroupId;
  readonly targets: readonly NavigationTarget[];
  readonly feature?: InstitutionFeatureFlag;
  readonly plane: "tenant" | "platform" | "user";
  readonly studentOnly?: boolean;
  readonly activeMatch: "exact" | "section";
  readonly learnerOrder: number;
  readonly operatorOrder: number;
  readonly mobileSlot?: MobileNavigationSlot;
  readonly mobilePriority?: number;
};

export type ResolvedNavigationItem = {
  readonly id: string;
  readonly labelKey: NavigationLabelKey;
  readonly group: NavigationGroupId;
  readonly to: string;
  readonly end: boolean;
  readonly mobileSlot?: MobileNavigationSlot;
  readonly mobilePriority?: number;
};

export type ResolvedNavigationGroup = {
  readonly id: NavigationGroupId;
  readonly labelKey: NavigationLabelKey;
  readonly items: readonly ResolvedNavigationItem[];
};

export type NavigationModelContext = {
  readonly hasTenant: boolean;
  readonly tenantAuthorizationReady: boolean;
  readonly can: (permission: PermissionKey) => boolean;
  readonly featuresReady: boolean;
  readonly features: Partial<Record<InstitutionFeatureFlag, boolean>>;
  readonly platformAuthorizationReady: boolean;
  readonly isPlatformAdmin: boolean;
  readonly roles: readonly string[];
};

export const NAVIGATION_GROUP_LABELS: Readonly<
  Record<NavigationGroupId, NavigationLabelKey>
> = {
  workspace: "workspace",
  academic: "academic",
  administration: "institutionAdmin",
  platform: "platformAdmin",
};

/**
 * Canonical, source-backed primary navigation.
 *
 * Each destination mirrors an existing guarded route. Route alternatives are
 * ordered from operational/management views to learner/read views; visibility
 * is always derived from the server-backed permission context and feature
 * capabilities, never from role names.
 */
export const NAVIGATION_DEFINITIONS: readonly NavigationDefinition[] = [
  {
    id: "dashboard",
    labelKey: "dashboard",
    group: "workspace",
    targets: [{ to: "/" }],
    plane: "tenant",
    activeMatch: "exact",
    learnerOrder: 0,
    operatorOrder: 0,
    mobileSlot: "home",
  },
  {
    id: "assignments",
    labelKey: "assignments",
    group: "workspace",
    targets: [
      { to: "/assignments/manage", allOf: ["assignments.manage"] },
      { to: "/assignments", allOf: ["assignments.read"] },
    ],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 10,
    operatorOrder: 30,
    mobileSlot: "work",
    mobilePriority: 1,
  },
  {
    id: "assessments",
    labelKey: "assessments",
    group: "workspace",
    targets: [
      { to: "/assessments/manage", allOf: ["assessments.manage"] },
      { to: "/assessments", allOf: ["assessments.read"] },
    ],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 20,
    operatorOrder: 40,
    mobileSlot: "work",
    mobilePriority: 2,
  },
  {
    id: "grades",
    labelKey: "grades",
    group: "workspace",
    targets: [
      { to: "/grades/manage", allOf: ["grades.read_authorized"] },
      { to: "/grades", allOf: ["grades.read_own"] },
    ],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 30,
    operatorOrder: 60,
    mobileSlot: "grades",
  },
  {
    id: "timetable",
    labelKey: "timetable",
    group: "workspace",
    targets: [{ to: "/timetable", allOf: ["timetable.read"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 40,
    operatorOrder: 10,
    mobileSlot: "schedule",
    mobilePriority: 1,
  },
  {
    id: "calendar",
    labelKey: "calendar",
    group: "workspace",
    targets: [{ to: "/calendar", allOf: ["academics.read"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 50,
    operatorOrder: 20,
    mobileSlot: "schedule",
    mobilePriority: 2,
  },
  {
    id: "attendance",
    labelKey: "myAttendance",
    group: "workspace",
    targets: [{ to: "/attendance", allOf: ["attendance.read"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 60,
    operatorOrder: 50,
    mobileSlot: "work",
    mobilePriority: 3,
  },
  {
    id: "academicProfile",
    labelKey: "academicProfile",
    group: "workspace",
    targets: [{ to: "/academic-profile", allOf: ["grades.read_own"] }],
    studentOnly: true,
    plane: "tenant",
    activeMatch: "exact",
    learnerOrder: 65,
    operatorOrder: 115,
  },
  {
    id: "notifications",
    labelKey: "notifications",
    group: "workspace",
    targets: [{ to: "/notifications", allOf: ["notifications.read"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 70,
    operatorOrder: 70,
  },
  {
    id: "announcements",
    labelKey: "announcements",
    group: "workspace",
    targets: [
      { to: "/academic/announcements", allOf: ["announcements.read"] },
    ],
    feature: "announcements",
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 80,
    operatorOrder: 80,
  },
  {
    id: "content",
    labelKey: "content",
    group: "workspace",
    targets: [
      {
        to: "/content/manage",
        allOf: ["content.read", "content.manage"],
      },
      { to: "/content", allOf: ["content.read"] },
    ],
    feature: "content",
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 90,
    operatorOrder: 90,
  },
  {
    id: "reports",
    labelKey: "reports",
    group: "workspace",
    targets: [{ to: "/reports", allOf: ["reports.read"] }],
    feature: "reports",
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 100,
    operatorOrder: 100,
  },
  {
    id: "support",
    labelKey: "support",
    group: "workspace",
    targets: [{ to: "/support", allOf: ["support.cases.create"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 110,
    operatorOrder: 110,
  },
  {
    id: "appearance",
    labelKey: "appearance",
    group: "workspace",
    targets: [{ to: "/preferences/appearance" }],
    plane: "user",
    activeMatch: "section",
    learnerOrder: 120,
    operatorOrder: 120,
  },
  {
    id: "academicOverview",
    labelKey: "overview",
    group: "academic",
    targets: [{ to: "/academic", allOf: ["academics.read"] }],
    plane: "tenant",
    activeMatch: "exact",
    learnerOrder: 0,
    operatorOrder: 0,
  },
  {
    id: "academicYears",
    labelKey: "years",
    group: "academic",
    targets: [{ to: "/academic/years", allOf: ["academics.read"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 10,
    operatorOrder: 10,
  },
  {
    id: "academicPrograms",
    labelKey: "programs",
    group: "academic",
    targets: [{ to: "/academic/programs", allOf: ["academics.read"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 20,
    operatorOrder: 20,
  },
  {
    id: "academicCohorts",
    labelKey: "cohorts",
    group: "academic",
    targets: [{ to: "/academic/cohorts", allOf: ["academics.read"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 30,
    operatorOrder: 30,
  },
  {
    id: "academicSubjects",
    labelKey: "subjects",
    group: "academic",
    targets: [{ to: "/academic/subjects", allOf: ["academics.read"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 40,
    operatorOrder: 40,
  },
  {
    id: "academicOfferings",
    labelKey: "offerings",
    group: "academic",
    targets: [{ to: "/academic/offerings", allOf: ["academics.read"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 50,
    operatorOrder: 50,
  },
  {
    id: "participation",
    labelKey: "participation",
    group: "academic",
    targets: [{ to: "/academic/participation", allOf: ["academics.read"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 60,
    operatorOrder: 60,
  },
  {
    id: "tenantUsers",
    labelKey: "users",
    group: "administration",
    targets: [{ to: "/admin/users", allOf: ["users.manage"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 0,
    operatorOrder: 0,
  },
  {
    id: "auditLogs",
    labelKey: "auditLogs",
    group: "administration",
    targets: [{ to: "/admin/audit-logs", allOf: ["audit.read"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 10,
    operatorOrder: 10,
  },
  {
    id: "institutionSettings",
    labelKey: "settings",
    group: "administration",
    targets: [{ to: "/admin/settings", allOf: ["institutions.manage"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 20,
    operatorOrder: 20,
  },
  {
    id: "security",
    labelKey: "security",
    group: "administration",
    targets: [{ to: "/admin/security", allOf: ["institutions.manage"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 25,
    operatorOrder: 25,
  },
  {
    id: "rolesPermissions",
    labelKey: "rolesPermissions",
    group: "administration",
    targets: [{ to: "/admin/roles", allOf: ["users.manage"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 27,
    operatorOrder: 27,
  },
  {
    id: "supportQueue",
    labelKey: "supportQueue",
    group: "administration",
    targets: [{ to: "/admin/support", allOf: ["support.cases.manage"] }],
    plane: "tenant",
    activeMatch: "section",
    learnerOrder: 30,
    operatorOrder: 30,
  },
  {
    id: "platformOverview",
    labelKey: "platformOverview",
    group: "platform",
    targets: [{ to: "/platform" }],
    plane: "platform",
    activeMatch: "exact",
    learnerOrder: 0,
    operatorOrder: 0,
  },
  {
    id: "platformAdministrators",
    labelKey: "platformAdministrators",
    group: "platform",
    targets: [{ to: "/platform/administrators" }],
    plane: "platform",
    activeMatch: "section",
    learnerOrder: 10,
    operatorOrder: 10,
  },
  {
    id: "platformInstitutions",
    labelKey: "platformInstitutions",
    group: "platform",
    targets: [{ to: "/platform/institutions" }],
    plane: "platform",
    activeMatch: "section",
    learnerOrder: 20,
    operatorOrder: 20,
  },
  {
    id: "platformUsers",
    labelKey: "platformUsers",
    group: "platform",
    targets: [{ to: "/platform/users" }],
    plane: "platform",
    activeMatch: "section",
    learnerOrder: 30,
    operatorOrder: 30,
  },
];

const operationalPermissions: readonly PermissionKey[] = [
  "timetable.manage",
  "attendance.record",
  "assignments.manage",
  "assessments.manage",
  "grades.manage",
];

const administrationPermissions: readonly PermissionKey[] = [
  "users.manage",
  "audit.read",
  "institutions.manage",
  "support.cases.manage",
];

function targetIsAvailable(
  target: NavigationTarget,
  can: NavigationModelContext["can"],
): boolean {
  return target.allOf?.every(can) ?? true;
}

/**
 * Resolve the same canonical destination model for desktop and mobile.
 * Tenant navigation fails closed until a real selected tenant and its
 * server-backed authorization are ready. Platform visibility remains on its
 * independent global authorization plane.
 */
export function resolveNavigationModel(
  context: NavigationModelContext,
): ResolvedNavigationGroup[] {
  const visibleItems = NAVIGATION_DEFINITIONS.flatMap((definition) => {
    if (definition.plane === "platform") {
      if (
        !context.platformAuthorizationReady ||
        !context.isPlatformAdmin
      ) {
        return [];
      }
    } else if (definition.plane === "tenant") {
      if (!context.hasTenant) {
        return [];
      }
      if (definition.studentOnly && !context.roles.includes("student")) {
        return [];
      }
      const requiresResolvedAuthorization = definition.targets.some(
        (candidate) => (candidate.allOf?.length ?? 0) > 0,
      );
      if (
        requiresResolvedAuthorization &&
        !context.tenantAuthorizationReady
      ) {
        return [];
      }
      if (
        definition.feature &&
        (!context.featuresReady ||
          context.features[definition.feature] !== true)
      ) {
        return [];
      }
    }

    const target = definition.targets.find((candidate) =>
      targetIsAvailable(candidate, context.can),
    );
    if (!target) return [];

    return [
      {
        id: definition.id,
        labelKey: definition.labelKey,
        group: definition.group,
        to: target.to,
        end: definition.activeMatch === "exact",
        mobileSlot: definition.mobileSlot,
        mobilePriority: definition.mobilePriority,
        learnerOrder: definition.learnerOrder,
        operatorOrder: definition.operatorOrder,
      },
    ];
  });

  const hasTenantAdministration = administrationPermissions.some(
    context.can,
  );
  const isOperationalUser = operationalPermissions.some(context.can);
  const onlyGlobalPlane =
    !context.hasTenant &&
    context.platformAuthorizationReady &&
    context.isPlatformAdmin;

  const groupOrder: readonly NavigationGroupId[] = onlyGlobalPlane
    ? ["platform", "workspace", "academic", "administration"]
    : hasTenantAdministration
      ? ["administration", "workspace", "academic", "platform"]
      : ["workspace", "academic", "administration", "platform"];

  return groupOrder.flatMap((groupId) => {
    const items = visibleItems
      .filter((item) => item.group === groupId)
      .sort(
        (left, right) =>
          (isOperationalUser ? left.operatorOrder : left.learnerOrder) -
          (isOperationalUser ? right.operatorOrder : right.learnerOrder),
      )
      .map(({ learnerOrder: _learnerOrder, operatorOrder: _operatorOrder, ...item }) => item);

    if (items.length === 0) return [];
    return [
      {
        id: groupId,
        labelKey: NAVIGATION_GROUP_LABELS[groupId],
        items,
      },
    ];
  });
}
