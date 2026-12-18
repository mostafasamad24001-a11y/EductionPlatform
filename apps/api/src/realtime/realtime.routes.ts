import { PassThrough } from "node:stream";
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { requireIdentity, requireTenant } from "../authorization/index.js";
import { resolveTenantContext } from "../authorization/tenant-context.js";
import { resolveApplicationUser } from "../identity/resolve-user.js";
import type { RealtimeEvent, RealtimeConnected } from "@education-template/shared";
import { subscribeRealtime } from "./realtime-hub.js";
import {
  registerRealtimeStream,
  unregisterRealtimeStream,
  closeRealtimeStreams,
  realtimeStreamCount,
} from "./realtime-streams.js";

// Re-exported so existing shutdown and test imports keep working.
export { closeRealtimeStreams, realtimeStreamCount };

/**
 * Authenticated local realtime transport.
 *
 * `GET /api/v1/realtime` opens an Server-Sent-Events style stream over plain
 * HTTP. Design constraints honoured here:
 * - The bearer token travels in the Authorization header only — never a query
 *   string, because URLs end up in logs and referrers.
 * - Scope is derived server-side from requireIdentity + requireTenant; the
 *   client cannot choose a channel, so it cannot subscribe to another tenant
 *   or another user.
 * - No hijacking: the stream is sent as a normal reply payload so the CORS and
 *   security-header onSend hooks still apply.
 * - Heartbeats keep intermediaries from idling the connection out and let the
 *   client detect a dead socket.
 */

export const REALTIME_HEARTBEAT_INTERVAL_MS = 25_000;

/**
 * Re-check the server-owned membership on each heartbeat. SSE connections
 * otherwise outlive the request prehandlers and could keep receiving
 * membership-targeted hints after access is revoked.
 */
export async function hasActiveRealtimeTenantMembership(
  authUserId: string,
  applicationUserId: string,
  institutionId: string,
  expectedMembershipId: string,
): Promise<boolean> {
  try {
    const user = await resolveApplicationUser(authUserId);
    if (user.applicationUserId !== applicationUserId) return false;
    const tenant = await resolveTenantContext(applicationUserId, institutionId);
    return tenant.membership.id === expectedMembershipId;
  } catch {
    return false;
  }
}

function connectedFrame(payload: RealtimeConnected): string {
  return `event: connected\ndata: ${JSON.stringify(payload)}\n\n`;
}

function eventFrame(event: RealtimeEvent): string {
  return `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

export async function realtimeRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/realtime",
    {
      // REALTIME_CONNECT is charged after the identity is resolved so the
      // budget is per principal, not per address; the concurrency cap in
      // realtime-hub still applies on top of this connect-rate budget.
      preHandler: [
        requireIdentity,
        requireTenant,
        app.applyRateLimitPolicy("REALTIME_CONNECT"),
      ],
    },
    async (request: FastifyRequest, reply) => {
      const applicationUserId = request.auth.user.applicationUserId;
      const authUserId = request.auth.user.authUserId;
      const institutionId = request.tenant.institution.id;
      const membershipId = request.tenant.membership.id;

      const stream = new PassThrough();

      let closed = false;
      let heartbeat: NodeJS.Timeout | null = null;
      let unsubscribe: () => void = () => {};
      let accessCheckInFlight = false;

      const cleanup = (): void => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        unsubscribe();
        unregisterRealtimeStream(stream);
        if (!stream.writableEnded) {
          try {
            stream.end();
          } catch {
            // Already gone.
          }
        }
      };

      const write = (frame: string): void => {
        if (closed || stream.writableEnded || stream.destroyed) return;
        try {
          // A slow client can stop consuming this PassThrough. Do not continue
          // queueing event frames in memory: disconnect and let the client
          // reconnect and refresh its canonical state instead.
          if (!stream.write(frame)) cleanup();
        } catch {
          cleanup();
        }
      };

      // Subscribe before sending headers so a subscription-limit rejection is
      // still a plain 429 JSON response rather than a broken stream, and so a
      // rejected subscription never leaks an entry in the stream registry.
      try {
        unsubscribe = subscribeRealtime(
          { applicationUserId, membershipId, institutionId },
          (event) => write(eventFrame(event)),
        );
      } catch (error) {
        stream.destroy();
        throw error;
      }

      registerRealtimeStream(stream, institutionId);
      reply.raw.on("close", cleanup);
      reply.raw.on("error", cleanup);
      stream.on("close", cleanup);
      stream.on("error", cleanup);

      const connection: RealtimeConnected = {
        version: 1,
        connectionId: randomUUID(),
        institutionId,
        heartbeatIntervalMs: REALTIME_HEARTBEAT_INTERVAL_MS,
      };
      write(connectedFrame(connection));

      heartbeat = setInterval(() => {
        write(": ping\n\n");
        if (accessCheckInFlight || closed) return;
        accessCheckInFlight = true;
        void hasActiveRealtimeTenantMembership(
          authUserId,
          applicationUserId,
          institutionId,
          membershipId,
        ).then((isActive) => {
          if (!isActive) cleanup();
        }).finally(() => {
          accessCheckInFlight = false;
        });
      }, REALTIME_HEARTBEAT_INTERVAL_MS);
      if (typeof heartbeat.unref === "function") heartbeat.unref();

      reply.header("Content-Type", "text/event-stream; charset=utf-8");
      reply.header("Cache-Control", "no-cache, no-store, no-transform");
      reply.header("Connection", "keep-alive");
      reply.header("X-Accel-Buffering", "no");

      return reply.send(stream);
    },
  );
}
