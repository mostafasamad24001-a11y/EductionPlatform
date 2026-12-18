import Fastify, { type FastifyInstance } from "fastify";
import { healthRoutes } from "./modules/health/health.routes.js";
import { localAuthRoutes } from "./auth/local-auth.routes.js";
import { authSessionRoutes } from "./auth/auth-session.routes.js";
import { createAuthProvider } from "./auth/auth-provider.js";
import { meRoutes } from "./modules/me/me.routes.js";
import { meInstitutionsRoutes } from "./modules/me/me-institutions.routes.js";
import { meAuthorizationRoutes } from "./modules/me/me-authorization.routes.js";
import { mePlatformAuthorizationRoutes } from "./modules/me/me-platform-authorization.routes.js";
import { invitationRoutes } from "./modules/invitations/invitation.routes.js";
import { accountRoutes } from "./modules/account/account.routes.js";
import { academicYearRoutes } from "./modules/academic-years/academic-year.routes.js";
import { academicTermRoutes } from "./modules/academic-terms/academic-term.routes.js";
import { academicProgramRoutes } from "./modules/academic-programs/academic-program.routes.js";
import { academicLevelRoutes } from "./modules/academic-levels/academic-level.routes.js";
import { academicCohortRoutes } from "./modules/academic-cohorts/academic-cohort.routes.js";
import { subjectRoutes } from "./modules/subjects/subject.routes.js";
import { subjectOfferingRoutes } from "./modules/subject-offerings/subject-offering.routes.js";
import { academicEnrollmentRoutes } from "./modules/academic-enrollments/academic-enrollment.routes.js";
import { offeringEnrollmentRoutes } from "./modules/offering-enrollments/offering-enrollment.routes.js";
import { teachingAssignmentRoutes } from "./modules/teaching-assignments/teaching-assignment.routes.js";
import { scheduledSessionRoutes } from "./modules/scheduled-sessions/scheduled-session.routes.js";
import { discoveryRoutes } from "./modules/scheduled-sessions/discovery.routes.js";
import { recurrenceRoutes } from "./modules/scheduled-sessions/recurrence.routes.js";
import { roomRoutes } from "./modules/rooms/room.routes.js";
import { sessionTypeRoutes } from "./modules/session-types/session-type.routes.js";
import { attendanceRoutes } from "./modules/attendance/attendance.routes.js";
import { assignmentRoutes } from "./modules/assignments/assignment.routes.js";
import { assessmentManagementRoutes } from "./modules/assessments/assessment-management.routes.js";
import { assessmentStudentRoutes } from "./modules/assessments/assessment-student.routes.js";
import { gradeManagementRoutes } from "./modules/grades/grade-management.routes.js";
import { gradeStudentRoutes } from "./modules/grades/grade-student.routes.js";
import { contentRoutes } from "./modules/content/content.routes.js";
import { notificationRoutes } from "./modules/notification/notification.routes.js";
import { reportRoutes } from "./modules/reports/report.routes.js";
import { announcementRoutes } from "./modules/announcements/announcement.routes.js";
import { supportRoutes } from "./modules/support/support.routes.js";
import { membershipRoutes } from "./modules/memberships/membership.routes.js";
import { auditLogRoutes } from "./modules/audit-logs/audit-log.routes.js";
import { institutionConfigRoutes } from "./modules/institution-config/institution-config.routes.js";
import { brandingLogoRoutes } from "./modules/institution-config/branding-logo.routes.js";
import { platformAdminRoutes } from "./modules/platform-admin/platform-admin.routes.js";
import { calendarEventRoutes } from "./modules/calendar-events/calendar-event.routes.js";
import { calendarReadModelRoutes } from "./modules/calendar-read-model/calendar-read.routes.js";
import { holidayRoutes } from "./modules/holidays/holiday.routes.js";
import { closeDb } from "./lib/db/database.js";
import { buildLoggerOptions, REQUEST_ID_HEADER } from "./lib/logger-options.js";
import { createErrorHandler } from "./lib/errors/error-handler.js";
import { registerSecurityHeaders } from "./plugins/security-headers.js";
import { resolveConfig, type AppConfig } from "./config/env.js";
import { registerOpenApi } from "./openapi/index.js";
import { registerRouteInventory } from "./openapi/route-inventory.js";
import { registerRateLimit } from "./ratelimit/index.js";
import {
  closeRealtimeStreams,
  realtimeRoutes,
} from "./realtime/realtime.routes.js";
import { clearRealtimeSubscriptions } from "./realtime/realtime-hub.js";
import { setRealtimePublisherLogger } from "./realtime/realtime-publisher.js";
import { registerRequestDatabaseLifecycle } from "./lib/db/request-db-lifecycle.js";

/**
 * Application factory.
 *
 * Creates and configures a Fastify instance with:
 * - health routes (public)
 * - /me routes (authenticated)
 * - structured logging (level + redaction from validated configuration)
 * - CORS (configured web origin plus exact Capacitor WebView origins)
 * - fixed security headers (plan 40)
 * - request ID generation
 * - centralized error handler
 *
 * Business modules will register here as the application grows.
 * This file must remain focused on composition, not business logic.
 */
export async function buildApp(
  config: AppConfig = resolveConfig(process.env),
): Promise<FastifyInstance> {
  // Build rate limit config first to determine trustProxy setting
  const { buildRateLimitConfig } = await import("./ratelimit/config.js");
  const rateLimitConfig = buildRateLimitConfig();

  // Proxy trust: off unless RATE_LIMIT_TRUST_PROXY opts in. When a hop budget
  // is configured it narrows how many forwarded hops Fastify will believe, so
  // a client cannot forge its own rate-limit bucket by prepending an
  // X-Forwarded-For entry to a request that already traversed the proxy chain.
  const trustProxyHops = rateLimitConfig.trustProxyHops;
  const trustProxy =
    rateLimitConfig.trustProxy && trustProxyHops != null
      ? (_address: string, hop: number) => hop < trustProxyHops
      : rateLimitConfig.trustProxy;

  const app = Fastify({
    logger: buildLoggerOptions(config.logLevel),
    requestIdHeader: REQUEST_ID_HEADER,
    genReqId: () => crypto.randomUUID(),
    trustProxy,
    // Local storage capabilities are signed payloads carried in one path
    // segment; Fastify's 100-character default rejects them before routing.
    routerOptions: { maxParamLength: 2048 },
  });

  registerRequestDatabaseLifecycle(app);

  // API responses can contain private tenant data. Keep them out of shared
  // caches by default, even when a route forgets to set an explicit policy.
  // Routes already marked no-store retain their stricter/custom directives.
  app.addHook("onSend", async (request, reply, payload) => {
    if (request.url.startsWith("/api/")) {
      const cacheControl = reply.getHeader("cache-control");
      if (
        typeof cacheControl !== "string" ||
        !/\bno-store\b/i.test(cacheControl)
      ) {
        reply.header("Cache-Control", "private, no-store, max-age=0");
      }
    }
    return payload;
  });

  // ---------------------------------------------------------------------------
  // Global error handler
  // ---------------------------------------------------------------------------

  app.setErrorHandler(createErrorHandler());

  // Route inventory — must be installed before any route registers so every
  // router entry (including plugin-scoped ones) is captured for the OpenAPI
  // contract test's independent second opinion.
  registerRouteInventory(app);

  // ---------------------------------------------------------------------------
  // Global plugins
  // ---------------------------------------------------------------------------

  // Fixed security headers on every response (plan 40). Added directly on the
  // root instance before any route registration so every child plugin context
  // inherits the hook; a header already set by a route is preserved.
  registerSecurityHeaders(app);

  // Cookies — required by the HttpOnly refresh cookie and the readable CSRF
  // cookie that back the canonical login/refresh/logout boundary. Registered
  // on the root instance so every route context inherits request.cookies and
  // reply.setCookie.
  await app.register(import("@fastify/cookie"));

  // CORS — the configured web origin plus only the two origins generated by
  // this Capacitor baseline. The native origin permits transport only; API
  // authorization still comes from the canonical bearer/session boundary.
  // Unknown origins receive no Access-Control-Allow-Origin header.
  const capacitorOrigins = ["capacitor://localhost", "https://localhost"];
  await app.register(import("@fastify/cors"), {
    origin: [config.corsOrigin, ...capacitorOrigins],
    credentials: true,
  });

  // Rate limiting — registered early so it applies to all routes. The
  // returned policy factory lets sensitive routes opt into AUTH_SENSITIVE.
  const { applyPolicy } = await registerRateLimit(app);

  // OpenAPI documentation (development/test default; production opt-in)
  await registerOpenApi(app, { config });

  // One explicitly selected server-side verifier serves every authenticated
  // route. Local mode reuses this same provider for its rotating session
  // lifecycle; hosted mode verifies Supabase JWTs without elevated credentials.
  const localSessionProvider =
    config.authMode === "local" ? createAuthProvider("local") : undefined;
  const authProvider =
    localSessionProvider ??
    createAuthProvider(config.authMode, process.env["SUPABASE_URL"]);
  app.decorate("authProvider", authProvider);
  app.addHook("onClose", async () => {
    authProvider.close();
  });

  // ---------------------------------------------------------------------------
  // Route modules
  // ---------------------------------------------------------------------------

  // Public routes
  await app.register(healthRoutes);

  // Authenticated routes
  await app.register(meRoutes);
  await app.register(meInstitutionsRoutes);

  // Tenant-scoped authorization context
  await app.register(meAuthorizationRoutes);

  // Platform admin status discovery (global, not tenant-scoped)
  await app.register(mePlatformAuthorizationRoutes);

  // Invitation management (tenant-scoped, requires authorization)
  await app.register(invitationRoutes);

  // Account activation (pre-link, requires Supabase identity only)
  await app.register(accountRoutes);

  // Academic structure (tenant-scoped, requires authorization)
  await app.register(academicYearRoutes);
  await app.register(academicTermRoutes);
  await app.register(academicProgramRoutes);
  await app.register(academicLevelRoutes);
  await app.register(academicCohortRoutes);
  await app.register(subjectRoutes);
  await app.register(subjectOfferingRoutes);

  // Academic participation (tenant-scoped, requires authorization)
  await app.register(academicEnrollmentRoutes);
  await app.register(offeringEnrollmentRoutes);
  await app.register(teachingAssignmentRoutes);

  // Scheduled sessions (tenant-scoped, requires authorization)
  await app.register(scheduledSessionRoutes);

  // Scheduled session discovery — offering/teacher selection for timetable
  // management. requirePermission("timetable.manage") only; independent of
  // academics.read/manage.
  await app.register(discoveryRoutes);
  await app.register(recurrenceRoutes);
  await app.register(roomRoutes);
  await app.register(sessionTypeRoutes);
  await app.register(attendanceRoutes);
  await app.register(assignmentRoutes);
  await app.register(assessmentManagementRoutes);
  await app.register(assessmentStudentRoutes);

  // Grades (tenant-scoped, requires authorization)
  await app.register(gradeManagementRoutes);
  await app.register(gradeStudentRoutes);

  // Content / Learning Materials (tenant-scoped, requires authorization)
  await app.register(contentRoutes);

  // Notifications (tenant-scoped, requires authorization)
  await app.register(notificationRoutes);

  // Realtime stream (tenant-scoped subscription; no extra permission — any
  // active member may listen to its own tenant's freshness hints)
  await app.register(realtimeRoutes);

  // Reports (tenant-scoped, requires authorization)
  await app.register(reportRoutes);

  // Announcements (tenant-scoped, requires authorization)
  await app.register(announcementRoutes);

  // Support requests (tenant-scoped; requester surface needs
  // support.cases.create, staff surface needs support.cases.manage)
  await app.register(supportRoutes);

  // Membership identity resolution (tenant-scoped, requires authorization)
  await app.register(membershipRoutes);

  // Audit logs (tenant-scoped, requires audit.read)
  await app.register(auditLogRoutes);

  // Institution configuration (tenant-scoped, requires institutions.manage)
  await app.register(institutionConfigRoutes);

  // Institution branding logo (tenant-scoped, requires institutions.manage)
  await app.register(brandingLogoRoutes);

  // Platform administrators + global institution reads
  // (global plane — requireIdentity + requirePlatformAdmin, no tenant context)
  await app.register(platformAdminRoutes);

  // Generic institution calendar events (tenant-scoped)
  // Reads require academics.read; writes require academics.manage.
  await app.register(calendarEventRoutes);

  // Unified calendar projection (tenant-scoped, role/resource-filtered reads)
  // and DATE-only institution holidays (member reads, academic-manager creates).
  await app.register(calendarReadModelRoutes);
  await app.register(holidayRoutes);

  // Local development authentication. Registered only when the resolved auth
  // mode is "local"; the plugins re-check the option so the gate cannot be
  // bypassed by calling them directly.
  //
  // One provider instance owns the in-memory rotating refresh store and is
  // shared by the login route and the canonical refresh/logout routes.
  if (localSessionProvider) {
    const sessionOptions = {
      authMode: config.authMode,
      provider: localSessionProvider,
      secureCookies: config.mode === "production",
      applyPolicy,
    };

    // Canonical session lifecycle: POST /api/v1/auth/refresh, /auth/logout
    await app.register(authSessionRoutes, sessionOptions);

    // Local persona login + identity: POST /api/v1/auth/local/login, GET .../me
    await app.register(localAuthRoutes, sessionOptions);

  }

  // Graceful shutdown: drain database connection pool when Fastify closes
  app.addHook("onClose", async () => {
    // Realtime first: close live streams and drop subscriptions so a closing
    // server never keeps a privileged connection (or a fan-out entry) alive.
    closeRealtimeStreams();
    clearRealtimeSubscriptions();
    await closeDb();
  });

  // Realtime diagnostics flow through the Fastify logger, never console.
  setRealtimePublisherLogger({
    warn: (payload: unknown, message: string) => {
      app.log.warn(payload as Record<string, unknown>, message);
    },
  });

  return app;
}
