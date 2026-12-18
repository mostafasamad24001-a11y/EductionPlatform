import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRealtimeClient } from "./index.js";

const providers = vi.hoisted(() => ({
  local: { kind: "local" as const, subscribe: vi.fn() },
  supabase: { kind: "supabase" as const, subscribe: vi.fn() },
  createLocal: vi.fn(),
  createSupabase: vi.fn(),
}));

vi.mock("./local-realtime-provider.js", () => ({
  createLocalRealtimeClient: providers.createLocal,
  parseSseBuffer: vi.fn(),
}));

vi.mock("./supabase-realtime-provider.js", () => ({
  createSupabaseRealtimeClient: providers.createSupabase,
}));

beforeEach(() => {
  providers.createLocal.mockReset().mockReturnValue(providers.local);
  providers.createSupabase.mockReset().mockReturnValue(providers.supabase);
});

describe("createRealtimeClient", () => {
  it("keeps authenticated Fastify SSE active without selecting unconfigured Supabase Realtime", () => {
    expect(createRealtimeClient()).toBe(providers.local);
    expect(providers.createLocal).toHaveBeenCalledTimes(1);
    expect(providers.createSupabase).not.toHaveBeenCalled();
  });
});
