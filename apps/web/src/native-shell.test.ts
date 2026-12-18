import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "../capacitor.config";

const readProjectFile = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

const html = readProjectFile("../index.html");
const earlyShell = readProjectFile("../public/early-shell.css");
const globalCss = readProjectFile("./styles/global.css");
const androidManifest = readProjectFile("../android/app/src/main/AndroidManifest.xml");
const androidStyles = readProjectFile("../android/app/src/main/res/values/styles.xml");
const androidStylesApi26 = readProjectFile("../android/app/src/main/res/values-v26/styles.xml");
const androidColors = readProjectFile("../android/app/src/main/res/values/colors.xml");
const iosInfo = readProjectFile("../ios/App/App/Info.plist");
const iosLaunch = readProjectFile("../ios/App/App/Base.lproj/LaunchScreen.storyboard");

describe("native presentation shell", () => {
  it("keeps the cover viewport zoomable and paints the shell before React starts", () => {
    expect(html).toContain("width=device-width, initial-scale=1.0, viewport-fit=cover");
    expect(html).not.toMatch(/user-scalable\s*=\s*no|max(?:imum)?-scale\s*=/i);
    expect(html.indexOf("/early-shell.css")).toBeLessThan(
      html.indexOf("/locale-boot.js"),
    );
    expect(earlyShell).toContain("background-color: #F8F9F6");
    expect(earlyShell).toContain("100dvh");
    expect(config.zoomEnabled).toBe(true);
  });

  it("defines safe insets once and maps logical sides for RTL", () => {
    expect(globalCss.match(/env\(safe-area-inset-/g)).toHaveLength(4);
    expect(globalCss).toContain("--app-safe-area-inline-start: var(--app-safe-area-left)");
    expect(globalCss).toContain('html[dir="rtl"]');
    expect(globalCss).toContain("--app-safe-area-inline-start: var(--app-safe-area-right)");
    expect(globalCss).toContain(".app-dialog-overlay-safe");
    expect(globalCss).toContain(".app-dialog-edge-overlay");
    expect(globalCss).toContain(".app-toast-region");
    expect(globalCss).toContain("90dvh");
  });

  it("uses matching static light launch surfaces and preserves native orientation", () => {
    expect(androidColors).toContain("#F1F5F2");
    expect(androidStyles).toContain("@color/native_shell_background");
    expect(androidStyles).toContain("@drawable/native_splash_icon");
    expect(androidStylesApi26).toContain("android:windowLightNavigationBar");
    expect(androidManifest).toContain('android:windowSoftInputMode="adjustResize"');
    expect(androidManifest).toContain("orientation|keyboardHidden|keyboard|screenSize");
    expect(iosInfo).toContain("<string>UIStatusBarStyleDarkContent</string>");
    expect(iosInfo).toContain("<string>Light</string>");
    expect(iosInfo).toContain("UIInterfaceOrientationLandscapeLeft");
    expect(iosInfo).toContain("UIInterfaceOrientationLandscapeRight");
    expect(iosLaunch).toContain('red="0.945098" green="0.960784" blue="0.949020"');
    expect(iosLaunch).not.toContain('image="Splash"');
  });

  it("keeps auth and short-screen routes vertically reachable", () => {
    expect(globalCss).toContain("overflow-x: clip");
    expect(globalCss).toContain("min-height: 100dvh");
    expect(globalCss).toContain("calc(100dvh - 4rem - var(--app-safe-area-top)");
    expect(globalCss).not.toMatch(/\.auth-page,\s*\.state-page\s*\{[^}]*overflow:\s*hidden/s);
  });

  it("keeps mobile navigation text readable, wrapping, and clear of page content", () => {
    expect(globalCss).toMatch(/\.app-mobile-tab\s*\{[^}]*font-size:\s*\.75rem/s);
    expect(globalCss).toMatch(/\.app-mobile-tab\s*\{[^}]*min-height:\s*3rem/s);
    expect(globalCss).toMatch(/\.app-mobile-tab\s*>\s*span\s*\{[^}]*white-space:\s*normal/s);
    expect(globalCss).toMatch(/\.app-mobile-tab\s*>\s*span\s*\{[^}]*overflow-wrap:\s*anywhere/s);
    expect(globalCss).not.toContain("font-size: .62rem");
    expect(globalCss).not.toContain("text-overflow: ellipsis; white-space: nowrap");
    expect(globalCss).toContain("--app-mobile-tabs-reserved-height");
    expect(globalCss).toContain("padding-block-end: max(4.5rem, var(--app-mobile-tabs-reserved-height, 0px))");
  });

  it("preserves practical touch dimensions for labeled icon actions", () => {
    expect(globalCss).toMatch(/:is\(button, a\)\[aria-label\][\s\S]*?min-inline-size:\s*2\.75rem/);
    expect(globalCss).toMatch(/:is\(button, a\)\[aria-labelledby\][\s\S]*?min-block-size:\s*2\.75rem/);
    expect(globalCss).toContain(":not(.calendar-hit-area)");
  });
});
