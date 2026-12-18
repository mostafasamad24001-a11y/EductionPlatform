import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { usePlatformAuthorization } from "@/features/platform-authorization";
import { InstitutionSelector } from "@/features/institutions/InstitutionSelector";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { LanguageSwitcher } from "@/features/localization/language-switcher";
import { SupportContact } from "@/features/institution-settings/support-contact";
import { useInstitutionBranding } from "@/features/institution-config";
import { useInstitutionCapabilities } from "@/features/institution-config";
import { resolveBrandAssetUrl } from "@/features/institution-config/brand-assets";
import { CampusBrand } from "@/components/CampusBrand";
import { RouteBoundary } from "./error-boundaries";
import { NetworkStatusBanner } from "./NetworkStatusBanner";
import { useModalFocus } from "@/lib/accessibility/use-modal-focus";
import { canProceedWithNativeLeave } from "@/lib/native-navigation-state";
import {
  resolveNavigationModel,
  type MobileNavigationSlot,
  type ResolvedNavigationGroup,
  type ResolvedNavigationItem,
} from "./navigation-model";

interface NavItem extends ResolvedNavigationItem {
  label: string;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

interface MobileNavItem extends NavItem {
  slot: MobileNavigationSlot;
}

function getMobileNavItems(groups: NavGroup[]): MobileNavItem[] {
  const items = groups.flatMap((group) => group.items);
  const slots: readonly MobileNavigationSlot[] = [
    "home",
    "schedule",
    "work",
    "grades",
  ];

  return slots.flatMap((slot) => {
    const item = items
      .filter((candidate) => candidate.mobileSlot === slot)
      .sort(
        (left, right) =>
          (left.mobilePriority ?? 0) - (right.mobilePriority ?? 0),
      )[0];
    return item ? [{ ...item, slot }] : [];
  });
}

function MobileNavIcon({
  slot,
}: {
  slot: MobileNavigationSlot | "menu";
}): React.JSX.Element {
  const shared = {
    className: "h-5 w-5",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    viewBox: "0 0 24 24",
    "aria-hidden": true as const,
  };

  const paths: Record<MobileNavigationSlot | "menu", React.ReactNode> = {
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
    schedule: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    work: <><rect x="4" y="5" width="16" height="16" rx="3" /><path d="M9 5V3h6v2M8 11h8M8 15h5" /></>,
    grades: <><path d="M4 19V5M4 19h17" /><path d="m7 15 4-4 3 2 5-6" /></>,
    menu: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  };

  return <svg {...shared}>{paths[slot]}</svg>;
}

/**
 * Build navigation groups from permissions AND feature flags.
 * Fail closed: while authorization/capabilities are loading or errored,
 * protected groups are hidden until resolved.
 */
function useNavGroups(): NavGroup[] {
  const { t } = useTranslation("navigation");
  const { isLoading, isError, can, roles } = useAuthorization();
  const { capabilities, isLoading: capsLoading, isError: capsError } = useInstitutionCapabilities();
  const platform = usePlatformAuthorization();
  const { selectedInstitutionId } = useInstitution();
  const model = resolveNavigationModel({
    hasTenant: selectedInstitutionId !== null,
    tenantAuthorizationReady: !isLoading && !isError,
    can,
    roles,
    featuresReady: !capsLoading && !capsError && !isLoading && !isError,
    features: capabilities,
    platformAuthorizationReady: !platform.isLoading && !platform.isError,
    isPlatformAdmin: platform.isPlatformAdmin,
  });

  return model.map((group: ResolvedNavigationGroup) => ({
    id: group.id,
    label: t(group.labelKey),
    items: group.items.map((item: ResolvedNavigationItem) => ({
      ...item,
      label: t(item.labelKey),
    })),
  }));
}

/**
 * Keep the browser title aligned with the localized, resource-safe page heading
 * without duplicating route labels or changing any route/domain behavior.
 */
function DocumentTitleSync(): null {
  const { t, i18n } = useTranslation("common");
  const location = useLocation();

  useEffect(() => {
    const root = document.querySelector(".app-main-inner");
    if (!root) return;

    const updateTitle = () => {
      const heading = root.querySelector("h1:not([hidden])");
      const pageTitle = heading?.textContent?.replace(/\s+/g, " ").trim();
      const appTitle = t("appTitle");
      document.title = pageTitle ? `${pageTitle} | ${appTitle}` : appTitle;
    };

    updateTitle();
    const observer = new MutationObserver(updateTitle);
    observer.observe(root, {
      childList: true,
      characterData: true,
      subtree: true,
    });

    return () => observer.disconnect();
  }, [
    i18n.language,
    location.pathname,
    location.search,
    location.hash,
    t,
  ]);

  return null;
}

/**
 * Sign-out control — reuses the existing useAuth().logout() mechanism.
 * No alternative logout implementation exists or is permitted.
 */
function SignOutButton(): React.JSX.Element {
  const { t } = useTranslation("common");
  const { logout } = useAuth();
  return (
    <button
      type="button"
      onClick={() => void logout()}
      className="app-signout w-full px-3 py-2 text-sm focus-visible:outline"
    >
      {t("signOut")}
    </button>
  );
}

function NavLinks({
  groups,
  onNavigate,
}: {
  groups: NavGroup[];
  onNavigate?: () => void;
}): React.JSX.Element {
  const { t } = useTranslation("navigation");
  const iconFor = (id: string) => {
    const paths: Record<string, React.ReactNode> = {
      dashboard: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
      assignments: <><rect x="4" y="4" width="16" height="17" rx="2.5" /><path d="M9 4V2h6v2M8 10h8M8 14h6" /></>,
      assessments: <><path d="M8 4h8l4 4v12H4V4h4z" /><path d="M8 12l2.5 2.5L16 9" /></>,
      grades: <><path d="M4 19V5M4 19h17" /><path d="m7 15 4-4 3 2 5-6" /></>,
      timetable: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
      calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 10h18M8 14h3" /></>,
      attendance: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 11l2 2 4-5" /></>,
      notifications: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
      academicOverview: <><path d="m3 8 9-5 9 5-9 5-9-5zM5 12v5l7 4 7-4v-5" /></>,
      academicYears: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 10h18M8 14h8" /></>,
      academicPrograms: <><path d="M3 7 12 3l9 4-9 4-9-4zM5 11v6l7 4 7-4v-6" /></>,
      academicCohorts: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M2 20v-1a7 7 0 0 1 14 0v1M15 15a5 5 0 0 1 7 4v1" /></>,
      academicSubjects: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21zM4 5.5v13A2.5 2.5 0 0 1 6.5 16H20" /></>,
      academicOfferings: <><path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5" /></>,
      announcements: <><path d="M4 11v2a2 2 0 0 0 2 2h2l4 5V4l-4 5H6a2 2 0 0 0-2 2Z" /><path d="m15 9 5-3v12l-5-3M8 15l1.5 5" /></>,
      content: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21zM4 5.5v13A2.5 2.5 0 0 1 6.5 16H20" /><path d="M8 7h8M8 10h6" /></>,
      reports: <><path d="M4 20V5M4 20h17" /><path d="m7 15 4-4 3 2 5-7" /></>,
      support: <><path d="M4 5h16v12H9l-5 4V5Z" /><path d="M8 9h8M8 13h5" /></>,
      participation: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 11l2 2 4-5" /></>,
      tenantUsers: <><circle cx="9" cy="8" r="3" /><path d="M2 20v-1a7 7 0 0 1 14 0v1M17 11h5M19.5 8.5v5" /></>,
      auditLogs: <><path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5" /><path d="M17 15v2" /></>,
      institutionSettings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z" transform="translate(-1 -1) scale(1.08)" /></>,
      supportQueue: <><path d="M4 5h16v12H9l-5 4V5Z" /><path d="M8 9h8M8 13h5" /><circle cx="18" cy="17" r="3" /><path d="M18 15.5v1.7l1 0.6" /></>,
      platformOverview: <><path d="M3 19h18M5 17V8l7-4 7 4v9M9 17v-5h6v5" /></>,
      platformAdministrators: <><circle cx="9" cy="8" r="3" /><path d="M2 20v-1a7 7 0 0 1 14 0v1M17 8h5M19.5 5.5v5" /></>,
      platformInstitutions: <><path d="M3 10 12 4l9 6M5 10v10M10 10v10M14 10v10M19 10v10M3 21h18" /></>,
      platformUsers: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M2 20v-1a7 7 0 0 1 14 0v1M16 15a5 5 0 0 1 6 4v1" /></>,
    };
    const shape = paths[id] ?? <><circle cx="12" cy="12" r="8" /><path d="M12 8v8M8 12h8" /></>;
    return <svg className="app-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shape}</svg>;
  };
  return (
    <nav aria-label={t("mainNav")} className="app-nav">
      {groups.map((group, index) => (
        <div className="app-nav-group" key={group.id || `section-${index}`}>
          {group.label && (
            <p className="app-nav-heading">
              {group.label}
            </p>
          )}
          <ul className="app-nav-list">
            {group.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `app-nav-link focus-visible:outline ${isActive ? "is-active" : ""}`
                  }
                >
                  {iconFor(item.id)}
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/**
 * A compact set of mobile destinations drawn only from the already-authorized
 * navigation groups. The drawer retains every secondary destination.
 */
function MobileTabBar({
  groups,
  onOpenMenu,
  navRef,
}: {
  groups: NavGroup[];
  onOpenMenu: () => void;
  navRef: React.RefObject<HTMLElement | null>;
}): React.JSX.Element {
  const { t } = useTranslation("navigation");
  const tabs = getMobileNavItems(groups).slice(0, 4);

  return (
    <nav ref={navRef} className="app-mobile-tabs md:hidden" aria-label={t("mainNav")} data-testid="mobile-bottom-navigation">
      {tabs.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          aria-label={item.label}
          className={({ isActive }) => `app-mobile-tab${isActive ? " is-active" : ""}`}
        >
          <MobileNavIcon slot={item.slot} />
          <span>{item.label}</span>
        </NavLink>
      ))}
      <button type="button" className="app-mobile-tab" onClick={onOpenMenu} aria-label={t("openMoreNav")}>
        <MobileNavIcon slot="menu" />
        <span>{t("moreNav")}</span>
      </button>
    </nav>
  );
}

/**
 * AppShell — the SINGLE authenticated application shell.
 *
 * Owns:
 * - desktop sidebar (md+)
 * - mobile top bar + permission-derived bottom tabs
 * - mobile overlay drawer (navigation + InstitutionSelector + Sign Out)
 * - global navigation (permission-gated)
 * - <Outlet /> for nested authenticated routes
 *
 * Rendered on EVERY authenticated app route: /, /admin/users, /academic/*.
 */
export function AppShell(): React.JSX.Element {
  const { t } = useTranslation("navigation");
  const { t: tc } = useTranslation("common");
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const { supabaseUser, isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const { can } = useAuthorization();
  const groups = useNavGroups();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const mobileTabsRef = useRef<HTMLElement>(null);
  const previousPathRef = useRef(location.pathname);
  const navigationContextRef = useRef("");
  const mountedRef = useRef(false);

  const {
    selectedInstitution: brandedInstitution,
    selectedInstitutionId,
  } = useInstitution();
  navigationContextRef.current = `${supabaseUser?.id ?? ""}:${selectedInstitutionId ?? ""}`;
  const brandingQuery = useInstitutionBranding();
  const brandLogoSignedUrl =
    brandingQuery.data &&
    brandedInstitution &&
    brandingQuery.data.institutionId === brandedInstitution.id
      ? (brandingQuery.data.branding.logo?.signedUrl ?? null)
      : null;
  const brandName = brandedInstitution?.name ?? tc("campusName");
  const brandLogoSrc = brandLogoSignedUrl ? resolveBrandAssetUrl(brandLogoSignedUrl) : null;

  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);
  const isActiveAttemptRoute =
    /^\/assessments\/[^/]+\/attempt\/[^/]+\/?$/.test(location.pathname);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Keep the active assessment's leave policy consistent for shell links as
  // well as Android system Back and native resource links.
  const guardAttemptNavigation = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (
        !isActiveAttemptRoute ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self")
      ) {
        return;
      }

      let destination: URL;
      try {
        destination = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (
        destination.origin !== window.location.origin ||
        destination.pathname === location.pathname
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      const originatingContext = navigationContextRef.current;
      const continueNavigation = () => {
        if (
          !mountedRef.current ||
          navigationContextRef.current !== originatingContext
        ) {
          return;
        }
        closeDrawer();
        navigate(
          `${destination.pathname}${destination.search}${destination.hash}`,
        );
      };
      const leaveCheck = canProceedWithNativeLeave();
      if (typeof leaveCheck === "boolean") {
        if (leaveCheck) continueNavigation();
      } else {
        void leaveCheck.then((allowed) => {
          if (allowed) continueNavigation();
        }, () => undefined);
      }
    },
    [closeDrawer, isActiveAttemptRoute, location.pathname, navigate],
  );

  useModalFocus(drawerRef, {
    active: isDrawerOpen,
    onEscape: closeDrawer,
  });

  // The fixed mobile navigation can grow when labels wrap or system/browser
  // text scaling is enabled. Reserve its measured height in the scrollable
  // main landmark so it never covers the last controls.
  useEffect(() => {
    const navigation = mobileTabsRef.current;
    const main = mainRef.current;
    if (!navigation || !main) return;

    const updateReservedHeight = () => {
      const height = navigation.getBoundingClientRect().height;
      main.style.setProperty(
        "--app-mobile-tabs-reserved-height",
        `${height}px`,
      );
    };

    updateReservedHeight();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(updateReservedHeight);
    observer?.observe(navigation);
    window.addEventListener("resize", updateReservedHeight);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateReservedHeight);
      main.style.removeProperty("--app-mobile-tabs-reserved-height");
    };
  }, []);

  // Focus the main landmark only after a route transition. Query/filter changes
  // and browser Back/Forward should not steal focus.
  useEffect(() => {
    if (previousPathRef.current === location.pathname) return;
    previousPathRef.current = location.pathname;
    if (navigationType !== "POP") {
      window.requestAnimationFrame(() =>
        mainRef.current?.focus({ preventScroll: true }),
      );
    }
  }, [location.pathname, navigationType]);

  return (
    <div
      className="app-frame min-h-[100dvh]"
      onClickCapture={guardAttemptNavigation}
    >
      <div className="app-shell-content">
      <a className="app-skip-link" href="#main-content">
        {tc("skipToMain")}
      </a>
      {/* Desktop sidebar */}
      <aside className="app-sidebar fixed inset-y-0 start-0 hidden flex-col border-e md:flex">
        <div className="flex min-h-[5rem] items-center border-b border-[var(--app-line)] px-5">
          <Link
            to="/"
            className={`app-brand flex min-w-0 items-center gap-3 focus-visible:outline${!brandLogoSrc ? " app-campus-lockup" : ""}`}
          >
              <CampusBrand
                variant={brandLogoSrc ? "mark" : "wordmark"}
                inverse
                decorative
                imageSrc={brandLogoSrc}
                className={brandLogoSrc ? "app-brand-mark app-shell-brand-mark" : "app-shell-campus-wordmark"}
              />
            <span className="truncate">{brandName}</span>
          </Link>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
          <NavLinks groups={groups} />
        </div>
        <div className="app-utility-stack grid gap-3 border-t p-4">
          <SupportContact />
          <InstitutionSelector />
          <LanguageSwitcher />
          <Link
            to="/about"
            className="flex min-h-11 items-center justify-center rounded-xl border border-[var(--app-line)] bg-[var(--app-paper)] px-3 text-sm font-semibold text-[var(--institution-brand-primary)] no-underline focus-visible:outline"
          >
            {tc("aboutCampus")}
          </Link>
          <SignOutButton />
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="app-topbar sticky top-0 z-30 flex items-center justify-between border-b px-3 md:hidden">
        <button
          ref={hamburgerRef}
          type="button"
          aria-expanded={isDrawerOpen}
          aria-controls="mobile-nav"
          aria-label={
            isDrawerOpen ? t("closeNav") : t("openNav")
          }
          onClick={() => setIsDrawerOpen((open) => !open)}
          className="grid h-11 w-11 place-items-center rounded-2xl text-[var(--app-ink)] transition-colors hover:bg-[var(--app-soft)] focus-visible:outline"
        >
          <svg
            className="h-6 w-6"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d={
                isDrawerOpen
                  ? "M6 18L18 6M6 6l12 12"
                  : "M4 6h16M4 12h16M4 18h16"
              }
            />
          </svg>
        </button>
        <span className="app-brand flex min-w-0 max-w-[58%] items-center gap-2">
          <CampusBrand
            variant="mark"
            decorative
            imageSrc={brandLogoSrc}
            className="app-brand-mark app-shell-brand-mark !h-9 !w-9"
          />
          <span className="truncate">{brandName}</span>
        </span>
        <div className="app-mobile-top-actions">
          {can("notifications.read") && (
            <Link to="/notifications" className="app-icon-button" aria-label={t("notifications")}>
              <ShellBellIcon />
            </Link>
          )}
        </div>
      </header>

      {/* Main content — offset by sidebar width on desktop */}
      <main ref={mainRef} id="main-content" tabIndex={-1} className="app-main md:ms-[17rem]">
        <NetworkStatusBanner />
        <header className="app-desktop-topbar hidden md:flex">
          <div className="app-context-label">
            <span className="app-context-kicker">{tc("appTitle")}</span>
            <span className="app-context-name" dir="auto">{brandName}</span>
          </div>
          <div className="app-topbar-controls">
            {can("notifications.read") && (
              <Link to="/notifications" className="app-icon-button app-notification-access" aria-label={t("notifications")} title={t("notifications")}>
                <ShellBellIcon />
              </Link>
            )}
            <div className="app-profile-chip">
              <span className="app-avatar" aria-hidden="true">{(applicationUser?.displayName || applicationUser?.email || "U").trim().charAt(0).toLocaleUpperCase()}</span>
              <span className="app-profile-copy">
                <span className="app-profile-name" dir="auto">{applicationUser?.displayName || tc("user")}</span>
                <span className="app-profile-email" dir="ltr">{applicationUser?.email ?? ""}</span>
              </span>
            </div>
          </div>
        </header>
        <div className="app-main-inner mx-auto">
          <DocumentTitleSync />
          {/* Suspense + error boundary around nested route content only:
              the shell itself stays mounted while chunks load or fail. */}
          <RouteBoundary>
            <Outlet />
          </RouteBoundary>
        </div>
      </main>
      <MobileTabBar
        groups={groups}
        onOpenMenu={() => setIsDrawerOpen(true)}
        navRef={mobileTabsRef}
      />
      </div>
      {isDrawerOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            data-testid="drawer-backdrop"
            data-modal-backdrop
            onClick={closeDrawer}
            aria-hidden="true"
            tabIndex={-1}
            className="app-drawer-backdrop absolute inset-0 border-0 p-0"
          />
          <div
            id="mobile-nav"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-nav-title"
            tabIndex={-1}
            className="app-drawer absolute inset-y-0 start-0 flex w-[min(21rem,88vw)] flex-col"
          >
            <div className="flex min-h-16 items-center justify-between gap-3 border-b border-[var(--app-line)] px-5">
              <span className="app-brand flex min-w-0 items-center gap-3">
                <CampusBrand
                  variant="mark"
                  decorative
                  imageSrc={brandLogoSrc}
                  className="app-brand-mark app-shell-brand-mark"
                />
                <span className="truncate">{brandName}</span>
              </span>
              <h2 id="mobile-nav-title" className="sr-only">{t("navMenu")}</h2>
              <button
                type="button"
                className="grid h-11 w-11 flex-none place-items-center rounded-xl text-[var(--app-ink)] focus-visible:outline"
                aria-label={tc("close")}
                onClick={closeDrawer}
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
              <NavLinks groups={groups} onNavigate={closeDrawer} />
            </div>
            <div className="app-utility-stack grid gap-3 border-t p-4">
              <SupportContact />
              <InstitutionSelector />
              <LanguageSwitcher />
              <Link
                to="/about"
                onClick={closeDrawer}
                className="flex min-h-11 items-center justify-center rounded-xl border border-[var(--app-line)] bg-[var(--app-paper)] px-3 text-sm font-semibold text-[var(--institution-brand-primary)] no-underline focus-visible:outline"
              >
                {tc("aboutCampus")}
              </Link>
              <SignOutButton />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ShellBellIcon(): React.JSX.Element {
  return <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>;
}
