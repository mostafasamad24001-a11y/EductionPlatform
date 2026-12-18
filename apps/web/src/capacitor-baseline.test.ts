import { describe, expect, it } from "vitest";
import config, {
  resolveCapacitorLoggingBehavior,
} from "../capacitor.config";

describe("Capacitor baseline", () => {
  it("keeps a single source-backed app identity and the built web directory", () => {
    expect(config.appId).toBe("com.educationtemplate.mobile");
    expect(config.appName).toBe("Education Template");
    expect(config.webDir).toBe("dist");
  });

  it("uses bundled assets and secure local WebView origins without live reload", () => {
    expect(config.server).toEqual({
      hostname: "localhost",
      iosScheme: "capacitor",
      androidScheme: "https",
      cleartext: false,
    });
    expect(config.server?.url).toBeUndefined();
    expect(config.server?.allowNavigation).toBeUndefined();
  });

  it("uses one native-owned safe-area system and a stable light startup surface", () => {
    expect(config.backgroundColor).toBe("#f1f5f2");
    expect(config.ios).toMatchObject({
      backgroundColor: "#f1f5f2",
      contentInset: "never",
    });
    expect(config.android?.backgroundColor).toBe("#f1f5f2");
    expect(config.plugins?.SystemBars).toEqual({
      insetsHandling: "native",
      initialViewportFitValueHint: "cover",
      style: "LIGHT",
      hidden: false,
    });
  });

  it("preserves zoom and disables Capacitor log bridging outside development", () => {
    expect(config.zoomEnabled).toBe(true);
    expect(config.loggingBehavior).toBe("none");
    expect(resolveCapacitorLoggingBehavior("development")).toBe("debug");
    expect(resolveCapacitorLoggingBehavior("production")).toBe("none");
  });

  it("does not declare speculative feature plugins", () => {
    expect(config.plugins?.Keyboard).toBeUndefined();
    expect(config.plugins?.SplashScreen).toBeUndefined();
    expect(config.plugins?.App).toBeUndefined();
  });
});
