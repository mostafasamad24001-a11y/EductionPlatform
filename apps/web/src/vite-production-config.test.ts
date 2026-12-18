import { describe, expect, it } from "vitest";
import { assertWebProductionBuildContract } from "../vite.production-config";

const validReleaseConfig = {
  command: "build",
  mode: "production",
  authMode: "supabase",
  buildTarget: undefined,
  apiBaseUrl: "https://api.example.test/api/v1",
  supabaseUrl: "https://project.supabase.co",
  supabaseAnonKey: "public-anon-key",
};

describe("production web build configuration contract", () => {
  it("rejects local demo authentication in a production build", () => {
    expect(() =>
      assertWebProductionBuildContract({
        ...validReleaseConfig,
        authMode: "local",
      }),
    ).toThrow("VITE_AUTH_MODE=supabase");
  });

  it("permits local auth only for the explicit native development build", () => {
    expect(() =>
      assertWebProductionBuildContract({
        ...validReleaseConfig,
        authMode: "local",
        buildTarget: "development",
      }),
    ).not.toThrow();
  });

  it("accepts complete hosted release configuration", () => {
    expect(() =>
      assertWebProductionBuildContract(validReleaseConfig),
    ).not.toThrow();
  });

  it("rejects missing auth mode and missing public endpoints", () => {
    expect(() =>
      assertWebProductionBuildContract({
        ...validReleaseConfig,
        authMode: undefined,
      }),
    ).toThrow("VITE_AUTH_MODE=supabase");
    expect(() =>
      assertWebProductionBuildContract({
        ...validReleaseConfig,
        apiBaseUrl: undefined,
      }),
    ).toThrow("VITE_API_BASE_URL is required");
    expect(() =>
      assertWebProductionBuildContract({
        ...validReleaseConfig,
        supabaseUrl: undefined,
      }),
    ).toThrow("VITE_SUPABASE_URL is required");
    expect(() =>
      assertWebProductionBuildContract({
        ...validReleaseConfig,
        supabaseAnonKey: undefined,
      }),
    ).toThrow("VITE_SUPABASE_ANON_KEY is required");
  });

  it("rejects insecure or local API origins in production builds", () => {
    for (const apiBaseUrl of [
      "/api/v1",
      "http://api.example.test/api/v1",
      "https://localhost/api/v1",
      "https://user:password@api.example.test/api/v1",
      "https://api.example.test/api/v1?debug=1",
    ]) {
      expect(() =>
        assertWebProductionBuildContract({
          ...validReleaseConfig,
          apiBaseUrl,
        }),
      ).toThrow("VITE_API_BASE_URL must be an absolute HTTPS URL");
    }
  });

  it("does not affect development server startup", () => {
    expect(() =>
      assertWebProductionBuildContract({
        command: "serve",
        mode: "development",
        authMode: "local",
        buildTarget: undefined,
        apiBaseUrl: undefined,
        supabaseUrl: undefined,
        supabaseAnonKey: undefined,
      }),
    ).not.toThrow();
  });
});
