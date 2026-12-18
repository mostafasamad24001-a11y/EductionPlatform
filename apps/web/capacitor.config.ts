import type { CapacitorConfig } from "@capacitor/cli";

export function resolveCapacitorLoggingBehavior(
  buildTarget: string | undefined,
): "none" | "debug" {
  return buildTarget === "development" ? "debug" : "none";
}

const config: CapacitorConfig = {
  appId: "com.educationtemplate.mobile",
  appName: "Education Template",
  webDir: "dist",
  backgroundColor: "#f1f5f2",
  zoomEnabled: true,
  loggingBehavior: resolveCapacitorLoggingBehavior(
    process.env["CAPACITOR_BUILD_TARGET"],
  ),
  ios: {
    backgroundColor: "#f1f5f2",
    contentInset: "never",
  },
  android: {
    backgroundColor: "#f1f5f2",
  },
  plugins: {
    SystemBars: {
      insetsHandling: "native",
      initialViewportFitValueHint: "cover",
      style: "LIGHT",
      hidden: false,
    },
  },
  server: {
    hostname: "localhost",
    iosScheme: "capacitor",
    androidScheme: "https",
    cleartext: false,
  },
};

export default config;
