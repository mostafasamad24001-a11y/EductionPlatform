import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@education-template/shared": path.resolve(
        __dirname,
        "../../packages/shared/src",
      ),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test-setup.ts"],
    env: {
      // Hosted mode for the suite, mirroring apps/api/vitest.config.ts which
      // forces AUTH_MODE=supabase. Local-mode behavior is opted into per test
      // with vi.stubEnv("VITE_AUTH_MODE", "local") + module reset. The root
      // .env ships VITE_AUTH_MODE=local for the running dev app.
      VITE_AUTH_MODE: "supabase",
      VITE_SUPABASE_URL: "https://test.supabase.co",
      VITE_SUPABASE_ANON_KEY: "test-anon-key",
      VITE_API_BASE_URL: "http://localhost:3001/api/v1",
    },
  },
});
