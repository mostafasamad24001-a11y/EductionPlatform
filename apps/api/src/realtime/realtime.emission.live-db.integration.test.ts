/**
 * Realtime emission — live database proof.
 *
 * This suite answers the only question unit tests cannot: does a *committed*
 * mutation actually emit an event, is it scoped to the right tenant and the
 * right membership, and does a *failed* mutation emit nothing?
 *
 * Requires TEST_DATABASE_URL and DB_TEST_CONFIRMATION=development (enforced by
 * the shared test-db helper).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  academic_cohorts,
  academic_enrollments,
  academic_terms,
  academic_years,
  application_users,
  audit_logs,
  institutions,
  institution_memberships,
  notification_recipients,
  notifications,
  offering_enrollments,
  scheduled_session_teachers,
  scheduled_sessions,
  subject_offerings,
  subjects,
} from "@education-template/database/schema";
import {
  closeTestDb,
  getTestDb,
  randomUuid,
  uniqueEmail,
} from "@education-template/database/tests/helpers";
import type { RealtimeEvent } from "@education-template/shared";
import {
  clearRealtimeSubscriptions,
  subscribeRealtime,
} from "./realtime-hub.js";
import * as notificationServiceModule from "../modules/notification/notification.service.js";
import { scheduledSessionService } from "../modules/scheduled-sessions/scheduled-session.service.js";
import {
  NotificationNotFoundError,
} from "../modules/notification/notification-errors.js";
import { ScheduledSessionNotFoundError } from "../lib/errors/app-errors.js";
import { createTestActor } from "../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));

const institutionIds: string[] = [];
const userIds: string[] = [];

interface TenantFixture {
  institutionId: string;
  userId: string;
  membershipId: string;
  offeringId: string;
}

interface Subscriber {
  events: RealtimeEvent[];
  unsubscribe: () => void;
}

beforeAll(() => {
  db = getTestDb();
});

afterAll(async () => {
  if (institutionIds.length) {
    await db.delete(scheduled_session_teachers).where(
      inArray(scheduled_session_teachers.institution_id, institutionIds),
    );
    await db.delete(scheduled_sessions).where(
      inArray(scheduled_sessions.institution_id, institutionIds),
    );
    await db.delete(notification_recipients).where(
      inArray(notification_recipients.institution_id, institutionIds),
    );
    await db.delete(notifications).where(
      inArray(notifications.institution_id, institutionIds),
    );
    await db.delete(offering_enrollments).where(
      inArray(offering_enrollments.institution_id, institutionIds),
    );
    await db.delete(academic_enrollments).where(
      inArray(academic_enrollments.institution_id, institutionIds),
    );
    await db.delete(subject_offerings).where(
      inArray(subject_offerings.institution_id, institutionIds),
    );
    await db.delete(subjects).where(
      inArray(subjects.institution_id, institutionIds),
    );
    await db.delete(academic_cohorts).where(
      inArray(academic_cohorts.institution_id, institutionIds),
    );
    await db.delete(academic_terms).where(
      inArray(academic_terms.institution_id, institutionIds),
    );
    await db.delete(academic_years).where(
      inArray(academic_years.institution_id, institutionIds),
    );
    await db.delete(audit_logs).where(inArray(audit_logs.institution_id, institutionIds));
    await db.delete(institution_memberships).where(
      inArray(institution_memberships.institution_id, institutionIds),
    );
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  if (userIds.length) {
    await db.delete(application_users).where(inArray(application_users.id, userIds));
  }
  await closeTestDb();
});

beforeEach(() => {
  clearRealtimeSubscriptions();
});

async function createTenantFixture(label: string): Promise<TenantFixture> {
  const institutionId = randomUuid();
  await db.insert(institutions).values({
    id: institutionId,
    name: label,
    slug: `rt-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${randomUuid().slice(0, 8)}`,
  });
  institutionIds.push(institutionId);

  const userId = randomUuid();
  await db.insert(application_users).values({
    id: userId,
    email: uniqueEmail("rt"),
    status: "active",
  });
  userIds.push(userId);

  const membershipId = randomUuid();
  await db.insert(institution_memberships).values({
    id: membershipId,
    institution_id: institutionId,
    user_id: userId,
    status: "active",
  });

  const yearId = randomUuid();
  await db.insert(academic_years).values({
    id: yearId,
    institution_id: institutionId,
    name: "2026",
    start_date: "2026-01-01",
    end_date: "2026-12-31",
    status: "active",
  });
  const termId = randomUuid();
  await db.insert(academic_terms).values({
    id: termId,
    institution_id: institutionId,
    academic_year_id: yearId,
    sequence: 1,
    name: "T1",
    start_date: "2026-01-01",
    end_date: "2026-06-30",
    status: "active",
  });
  const cohortId = randomUuid();
  await db.insert(academic_cohorts).values({
    id: cohortId,
    institution_id: institutionId,
    academic_year_id: yearId,
    name: "C1",
    status: "active",
  });
  const subjectId = randomUuid();
  await db.insert(subjects).values({
    id: subjectId,
    institution_id: institutionId,
    name: `${label} Math`,
    code: `M${randomUuid().slice(0, 4)}`,
    status: "active",
  });
  const offeringId = randomUuid();
  await db.insert(subject_offerings).values({
    id: offeringId,
    institution_id: institutionId,
    subject_id: subjectId,
    academic_term_id: termId,
    academic_cohort_id: cohortId,
    status: "active",
  });

  const enrollmentId = randomUuid();
  await db.insert(academic_enrollments).values({
    id: enrollmentId,
    institution_id: institutionId,
    institution_membership_id: membershipId,
    academic_cohort_id: cohortId,
    status: "active",
  });
  await db.insert(offering_enrollments).values({
    id: randomUuid(),
    institution_id: institutionId,
    academic_enrollment_id: enrollmentId,
    institution_membership_id: membershipId,
    subject_offering_id: offeringId,
    status: "active",
  });

  return { institutionId, userId, membershipId, offeringId };
}

/** A second, non-enrolled membership inside an existing tenant. */
async function addMembership(fixture: TenantFixture): Promise<string> {
  const userId = randomUuid();
  await db.insert(application_users).values({
    id: userId,
    email: uniqueEmail("rt"),
    status: "active",
  });
  userIds.push(userId);

  const membershipId = randomUuid();
  await db.insert(institution_memberships).values({
    id: membershipId,
    institution_id: fixture.institutionId,
    user_id: userId,
    status: "active",
  });
  return membershipId;
}

function subscribe(
  userId: string,
  membershipId: string,
  institutionId: string,
): Subscriber {
  const events: RealtimeEvent[] = [];
  const unsubscribe = subscribeRealtime(
    { applicationUserId: userId, membershipId, institutionId },
    (event) => void events.push(event),
  );
  return { events, unsubscribe };
}

async function insertNotification(
  fixture: TenantFixture,
  recipientMembershipIds: string[],
): Promise<string> {
  const notificationId = randomUuid();
  await db.insert(notifications).values({
    id: notificationId,
    institution_id: fixture.institutionId,
    event_type: "assignment_published",
    title: "Realtime fixture",
    body: "body",
    target_path: "/test",
    source_entity_type: "assignment",
    source_entity_id: randomUuid(),
  });
  for (const membershipId of recipientMembershipIds) {
    await db.insert(notification_recipients).values({
      institution_id: fixture.institutionId,
      notification_id: notificationId,
      membership_id: membershipId,
    });
  }
  return notificationId;
}

function actorFor(fixture: TenantFixture): ReturnType<typeof createTestActor> {
  return createTestActor({
    institutionId: fixture.institutionId,
    actorMembershipId: fixture.membershipId,
  });
}

describe("realtime emission — notification.created", () => {
  it("emits after commit, scoped to the enrolled recipients of that tenant", async () => {
    const tenantA = await createTenantFixture("Tenant A");
    const otherMembershipId = await addMembership(tenantA);
    const tenantB = await createTenantFixture("Tenant B");

    const a1 = subscribe(tenantA.userId, tenantA.membershipId, tenantA.institutionId);
    const a2 = subscribe(tenantA.userId, otherMembershipId, tenantA.institutionId);
    const b1 = subscribe(tenantB.userId, tenantB.membershipId, tenantB.institutionId);

    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: tenantA.institutionId,
      subjectOfferingId: tenantA.offeringId,
      assignmentId: randomUuid(),
      assignmentTitle: "Realtime assignment",
      actorMembershipId: tenantA.membershipId,
    });

    expect(a1.events).toHaveLength(1);
    const event = a1.events[0]!;
    expect(event.type).toBe("notification.created");
    expect(event.scope).toBe("USER");
    expect(event.institutionId).toBe(tenantA.institutionId);
    expect(event).not.toHaveProperty("targetMembershipIds");

    const [row] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(inArray(notifications.institution_id, [tenantA.institutionId]));
    expect(event.resourceId).toBe(row!.id);

    // Same tenant, untargeted membership: silent.
    expect(a2.events).toHaveLength(0);
    // Other tenant: silent.
    expect(b1.events).toHaveLength(0);

    a1.unsubscribe();
    a2.unsubscribe();
    b1.unsubscribe();
  });
});

describe("realtime emission — notification.updated", () => {
  it("emits mark-one-read to the acting membership only", async () => {
    const tenantA = await createTenantFixture("Read one A");
    const otherMembershipId = await addMembership(tenantA);
    const tenantB = await createTenantFixture("Read one B");

    const notificationId = await insertNotification(tenantA, [tenantA.membershipId]);

    const a1 = subscribe(tenantA.userId, tenantA.membershipId, tenantA.institutionId);
    const a2 = subscribe(tenantA.userId, otherMembershipId, tenantA.institutionId);
    const b1 = subscribe(tenantB.userId, tenantB.membershipId, tenantB.institutionId);

    await notificationServiceModule.markOneRead(
      tenantA.institutionId,
      tenantA.membershipId,
      notificationId,
      actorFor(tenantA),
    );
    await notificationServiceModule.markOneRead(
      tenantA.institutionId,
      tenantA.membershipId,
      notificationId,
      actorFor(tenantA),
    );

    expect(a1.events).toHaveLength(1);
    expect(a1.events[0]).toMatchObject({
      type: "notification.updated",
      scope: "USER",
      institutionId: tenantA.institutionId,
      resourceId: notificationId,
    });
    expect(a1.events[0]).not.toHaveProperty("targetMembershipIds");
    expect(a2.events).toHaveLength(0);
    expect(b1.events).toHaveLength(0);

    a1.unsubscribe();
    a2.unsubscribe();
    b1.unsubscribe();
  });

  it("emits mark-all-read with a null resourceId only when rows changed", async () => {
    const tenantA = await createTenantFixture("Read all A");
    await insertNotification(tenantA, [tenantA.membershipId]);
    await insertNotification(tenantA, [tenantA.membershipId]);

    const a1 = subscribe(tenantA.userId, tenantA.membershipId, tenantA.institutionId);

    const first = await notificationServiceModule.markAllRead(
      tenantA.institutionId,
      tenantA.membershipId,
      actorFor(tenantA),
    );
    expect(first.updatedCount).toBe(2);
    expect(a1.events).toHaveLength(1);
    expect(a1.events[0]).toMatchObject({
      type: "notification.updated",
      resourceId: null,
      scope: "USER",
    });

    const second = await notificationServiceModule.markAllRead(
      tenantA.institutionId,
      tenantA.membershipId,
      actorFor(tenantA),
    );
    expect(second.updatedCount).toBe(0);
    expect(a1.events).toHaveLength(1);

    a1.unsubscribe();
  });
});

describe("realtime emission — failed mutations are silent", () => {
  it("a rolled-back mark-read publishes nothing", async () => {
    const tenantA = await createTenantFixture("Failed read");
    const a1 = subscribe(tenantA.userId, tenantA.membershipId, tenantA.institutionId);

    await expect(
      notificationServiceModule.markOneRead(
        tenantA.institutionId,
        tenantA.membershipId,
        randomUuid(),
        actorFor(tenantA),
      ),
    ).rejects.toThrow(NotificationNotFoundError);

    expect(a1.events).toHaveLength(0);
    a1.unsubscribe();
  });

  it("a rolled-back schedule delete publishes nothing", async () => {
    const tenantA = await createTenantFixture("Failed delete");
    const a1 = subscribe(tenantA.userId, tenantA.membershipId, tenantA.institutionId);

    await expect(
      scheduledSessionService.deleteScheduledSession(
        randomUuid(),
        tenantA.institutionId,
        actorFor(tenantA),
      ),
    ).rejects.toThrow(ScheduledSessionNotFoundError);

    expect(a1.events).toHaveLength(0);
    a1.unsubscribe();
  });

  it("a rejected schedule create publishes nothing", async () => {
    const tenantA = await createTenantFixture("Failed create");
    const a1 = subscribe(tenantA.userId, tenantA.membershipId, tenantA.institutionId);

    await expect(
      scheduledSessionService.createScheduledSession(
        {
          subjectOfferingId: tenantA.offeringId,
          date: "2026-03-02",
          startTime: "10:00",
          endTime: "09:00",
        },
        tenantA.institutionId,
        actorFor(tenantA),
      ),
    ).rejects.toThrow();

    expect(a1.events).toHaveLength(0);
    a1.unsubscribe();
  });
});

describe("realtime emission — schedule.changed", () => {
  it("emits to every subscriber of the tenant and to nobody else", async () => {
    const tenantA = await createTenantFixture("Schedule A");
    const otherMembershipId = await addMembership(tenantA);
    const tenantB = await createTenantFixture("Schedule B");

    const a1 = subscribe(tenantA.userId, tenantA.membershipId, tenantA.institutionId);
    const a2 = subscribe(tenantA.userId, otherMembershipId, tenantA.institutionId);
    const b1 = subscribe(tenantB.userId, tenantB.membershipId, tenantB.institutionId);

    const session = await scheduledSessionService.createScheduledSession(
      {
        subjectOfferingId: tenantA.offeringId,
        date: "2026-03-02",
        startTime: "09:00",
        endTime: "10:00",
      },
      tenantA.institutionId,
      actorFor(tenantA),
    );

    expect(a1.events).toHaveLength(1);
    expect(a2.events).toHaveLength(1);
    expect(b1.events).toHaveLength(0);

    for (const event of [...a1.events, ...a2.events]) {
      expect(event).toMatchObject({
        type: "schedule.changed",
        scope: "INSTITUTION",
        institutionId: tenantA.institutionId,
        resourceId: session.id,
      });
      expect(event).not.toHaveProperty("targetMembershipIds");
    }

    await scheduledSessionService.deleteScheduledSession(
      session.id,
      tenantA.institutionId,
      actorFor(tenantA),
    );

    expect(a1.events).toHaveLength(2);
    expect(a2.events).toHaveLength(2);
    expect(b1.events).toHaveLength(0);
    expect(a1.events[1]!.type).toBe("schedule.changed");

    a1.unsubscribe();
    a2.unsubscribe();
    b1.unsubscribe();
  });

  it("refuses a cross-tenant delete without emitting anything", async () => {
    const tenantA = await createTenantFixture("Cross tenant A");
    const tenantB = await createTenantFixture("Cross tenant B");

    const session = await scheduledSessionService.createScheduledSession(
      {
        subjectOfferingId: tenantA.offeringId,
        date: "2026-03-09",
        startTime: "11:00",
        endTime: "12:00",
      },
      tenantA.institutionId,
      actorFor(tenantA),
    );

    const a1 = subscribe(tenantA.userId, tenantA.membershipId, tenantA.institutionId);
    const b1 = subscribe(tenantB.userId, tenantB.membershipId, tenantB.institutionId);
    a1.events.length = 0;
    b1.events.length = 0;

    await expect(
      scheduledSessionService.deleteScheduledSession(
        session.id,
        tenantB.institutionId,
        actorFor(tenantB),
      ),
    ).rejects.toThrow(ScheduledSessionNotFoundError);

    expect(a1.events).toHaveLength(0);
    expect(b1.events).toHaveLength(0);

    await scheduledSessionService.deleteScheduledSession(
      session.id,
      tenantA.institutionId,
      actorFor(tenantA),
    );
    expect(a1.events).toHaveLength(1);
    expect(b1.events).toHaveLength(0);

    a1.unsubscribe();
    b1.unsubscribe();
  });
});
