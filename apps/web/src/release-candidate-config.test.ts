import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import capacitorConfig from "../capacitor.config";

const repoRootCandidate = [
  resolve(process.cwd()),
  resolve(process.cwd(), "../.."),
].find((candidate) =>
  existsSync(resolve(candidate, "apps/web/android/app/build.gradle")),
);

if (!repoRootCandidate) {
  throw new Error("Could not locate the repository root for release metadata checks.");
}

const REPO_ROOT = repoRootCandidate;

function readRepoFile(path: string): string {
  return readFileSync(resolve(REPO_ROOT, path), "utf8");
}

function getAllMatches(source: string, expression: RegExp): string[] {
  return [...source.matchAll(expression)].map((match) => match[1] ?? "");
}

describe("release candidate identity and version metadata", () => {
  const rootPackage = JSON.parse(readRepoFile("package.json")) as {
    version: string;
  };
  const releaseVersion = rootPackage.version;
  const androidGradle = readRepoFile("apps/web/android/app/build.gradle");
  const iosProject = readRepoFile(
    "apps/web/ios/App/App.xcodeproj/project.pbxproj",
  );

  it("keeps the release version aligned across product and native metadata", () => {
    expect(releaseVersion).toBe("0.1.0");
    expect(
      JSON.parse(readRepoFile("apps/web/package.json")).version,
    ).toBe(releaseVersion);
    expect(
      JSON.parse(readRepoFile("apps/api/package.json")).version,
    ).toBe(releaseVersion);
    expect(
      JSON.parse(readRepoFile("packages/shared/package.json")).version,
    ).toBe(releaseVersion);
    expect(
      JSON.parse(readRepoFile("packages/database/package.json")).version,
    ).toBe(releaseVersion);
    expect(
      getAllMatches(iosProject, /MARKETING_VERSION = ([^;]+);/g),
    ).toEqual([releaseVersion, releaseVersion]);
    expect(androidGradle.match(/versionName\s+"([^"]+)"/)?.[1]).toBe(
      releaseVersion,
    );
    expect(readRepoFile("apps/api/src/modules/health/health.routes.ts")).toMatch(
      new RegExp(`version:\\s*"${releaseVersion}"`),
    );
    expect(readRepoFile("apps/api/src/openapi/index.ts")).toMatch(
      new RegExp(`version:\\s*"${releaseVersion}"`),
    );
  });

  it("keeps native build numbers positive and records them in both configurations", () => {
    const iosBuildNumbers = getAllMatches(
      iosProject,
      /CURRENT_PROJECT_VERSION = ([^;]+);/g,
    );
    expect(iosBuildNumbers).toEqual(["1", "1"]);
    expect(
      iosBuildNumbers.every(
        (value) => Number.isInteger(Number(value)) && Number(value) > 0,
      ),
    ).toBe(true);

    const androidBuildNumber = androidGradle.match(/versionCode\s+(\d+)/)?.[1];
    expect(androidBuildNumber).toBe("1");
    expect(Number(androidBuildNumber)).toBeGreaterThan(0);
  });

  it("keeps Capacitor, iOS, Android, URL callbacks, and app labels consistent", () => {
    const appId = "com.educationtemplate.mobile";
    const appName = "Education Template";
    const androidManifest = readRepoFile(
      "apps/web/android/app/src/main/AndroidManifest.xml",
    );
    const androidStrings = readRepoFile(
      "apps/web/android/app/src/main/res/values/strings.xml",
    );
    const iosPlist = readRepoFile("apps/web/ios/App/App/Info.plist");
    const iosProject = readRepoFile(
      "apps/web/ios/App/App.xcodeproj/project.pbxproj",
    );
    const nativeLinks = readRepoFile("apps/web/src/lib/native-links.ts");

    expect(capacitorConfig.appId).toBe(appId);
    expect(capacitorConfig.appName).toBe(appName);
    expect(androidStrings).toContain(`<string name="app_name">${appName}</string>`);
    expect(iosPlist).toContain(`<string>${appName}</string>`);
    // Web identity follows the approved Campus brand. Native package naming is
    // intentionally unchanged until the separately deferred native release.
    expect(readRepoFile("apps/web/index.html")).toContain(
      "<title>Campus — Education Platform</title>",
    );
    expect(androidGradle).toContain(`namespace = "${appId}"`);
    expect(androidGradle).toContain(`applicationId "${appId}"`);
    expect(
      getAllMatches(iosProject, /PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g),
    ).toEqual([appId, appId]);
    expect(androidManifest).toContain(`android:scheme="${appId}"`);
    expect(iosPlist).toContain(`<string>${appId}</string>`);
    expect(nativeLinks).toContain(`"${appId}:"`);
  });

  it("uses the supplied Campus browser and home-screen icons instead of the starter mark", () => {
    const html = readRepoFile("apps/web/index.html");
    expect(html).toContain(
      '<link rel="icon" type="image/png" sizes="64x64" href="/brand/favicon.png" />',
    );
    expect(html).toContain('href="/brand/apple-touch-icon.png"');
    const favicon = readFileSync(resolve(REPO_ROOT, "apps/web/public/brand/favicon.png"));
    expect([...favicon.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(existsSync(resolve(REPO_ROOT, "apps/web/public/brand/apple-touch-icon.png"))).toBe(true);
    expect(html).not.toContain("/vite.svg");
    expect(existsSync(resolve(REPO_ROOT, "apps/web/public/vite.svg"))).toBe(
      false,
    );
  });
});
