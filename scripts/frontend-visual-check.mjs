/**
 * Read-only browser audit of the local Campus demo. Uses system Chromium's CDP,
 * not a test-only auth bypass or a third-party browser dependency.
 * Usage: node scripts/frontend-visual-check.mjs https://<development-host>
 * Only demo sign-in is performed; no academic records are written.
 */
import { spawn } from "node:child_process";
import { mkdir, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const origin = process.argv[2];
if (!origin || !/^https?:\/\//.test(origin)) throw new Error("Supply the development app URL.");
const output = process.argv.find((arg) => arg.startsWith("--output="))?.slice("--output=".length)
  ?? "generated-artifacts/frontend-batch2";
await mkdir(output, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), "campus-browser-"));
const port = 9237;
const browser = spawn("chromium", [
  "--headless=new", "--no-sandbox", "--disable-dev-shm-usage",
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "about:blank",
], { stdio: "ignore" });
const pending = new Map();
const browserErrors = [];
const reportNetwork = [];
const requestUrls = new Map();
let socket;
let nextId = 1;

async function connect() {
  let target;
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
      target = await response.json();
      break;
    } catch { await delay(200); }
  }
  if (!target) throw new Error("Chromium did not start.");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      clearTimeout(entry.timer);
      if (message.error) entry.reject(new Error(message.error.message));
      else entry.resolve(message.result);
    } else if (message.method === "Network.requestWillBeSent") {
      const { requestId, request } = message.params;
      requestUrls.set(requestId, request.url);
      if (new URL(request.url).pathname.startsWith("/api/v2/reports/")) {
        reportNetwork.push({ method: request.method, url: request.url });
      }
    } else if (message.method === "Network.loadingFailed") {
      const url = requestUrls.get(message.params.requestId);
      if (url && new URL(url).pathname.startsWith("/api/v2/reports/")) {
        reportNetwork.push({
          url,
          failure: message.params.errorText,
          canceled: message.params.canceled,
        });
      }
      requestUrls.delete(message.params.requestId);
    } else if (message.method === "Runtime.exceptionThrown") {
      const details = message.params.exceptionDetails;
      browserErrors.push({
        message: details.exception?.description ?? details.text,
        url: details.url,
        stack: details.stackTrace?.callFrames?.slice(0, 5),
      });
    } else if (message.method === "Network.responseReceived") {
      const response = message.params.response;
      const path = new URL(response.url).pathname;
      if (path.startsWith("/api/v2/reports/")) {
        reportNetwork.push({ status: response.status, url: response.url });
      }
      const academicRequest = /\/(scheduled-sessions|attendance|assignments|assessments|grades|content)(\/|[?]|$)/.test(path);
      const batch3Request = /\/(invitations|announcements|notifications|support|institution-config)(\/|[?]|$)/.test(path) ||
        path.startsWith("/api/v2/reports/");
      const batch5Request = path.startsWith("/api/v2/reports/attendance/own") ||
        /\/me\/grades(\/|$)/.test(path);
      if ((response.status >= 500 && path.startsWith("/api/")) ||
        (process.argv.includes("--batch2") && response.status >= 400 && academicRequest) ||
        (process.argv.includes("--batch3") && response.status >= 400 && batch3Request) ||
        (process.argv.includes("--batch5") && response.status >= 400 && batch5Request)) {
        const failure = { message: `HTTP ${response.status}`, path };
        browserErrors.push(failure);
        if (academicRequest) {
          cdp("Network.getResponseBody", { requestId: message.params.requestId })
            .then(({ body }) => {
              try {
                const payload = JSON.parse(body);
                failure.reason = payload.error?.message;
                failure.code = payload.error?.code;
                failure.details = payload.error?.details;
              } catch { /* Preserve the HTTP failure even for non-JSON responses. */ }
            }).catch(() => {});
        }
      }
    }
  });
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Network.enable");
}

function cdp(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP timeout: ${method}`));
    }, 20000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
}

async function waitFor(expression, label) {
  for (let i = 0; i < 120; i++) {
    if (await evaluate(expression)) return;
    await delay(150);
  }
  throw new Error(`Timed out: ${label}`);
}

async function viewport(width, height = 1000) {
  await cdp("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile: width < 768,
  });
}

async function go(path) {
  const usedAppNavigation = await evaluate(`(() => {
    if (!document.querySelector('.app-sidebar')) return false;
    if (location.pathname + location.search === ${JSON.stringify(path)}) return true;
    const link = [...document.querySelectorAll('a[href]')].find(a =>
      a.getAttribute('href') === ${JSON.stringify(path)});
    if (link) link.click();
    else {
      // Exercise the normal client router/guards without repeatedly rotating
      // refresh cookies through full-document reloads during a viewport audit.
      history.pushState(null, '', ${JSON.stringify(path)});
      dispatchEvent(new PopStateEvent('popstate'));
    }
    return true;
  })()`);
  if (!usedAppNavigation) await cdp("Page.navigate", { url: `${origin}${path}` });
  await waitFor(`(() => {
    const expected = new URL(${JSON.stringify(path)}, location.origin);
    return location.pathname === expected.pathname &&
      [...expected.searchParams].every(([key, value]) => new URLSearchParams(location.search).get(key) === value);
  })()`, `navigate ${path}`);
  await waitFor("document.readyState === 'complete'", `load ${path}`);
  await waitFor("!!document.querySelector('h1')", `heading ${path}`);
  await delay(900);
  // A full navigation may briefly leave the previous document visible before
  // the authenticated app's initialization/loading boundary replaces it.
  await waitFor("!!document.querySelector('h1')", `settled heading ${path}`);
  const title = await evaluate("document.querySelector('h1')?.textContent?.trim()");
  if (!title || /^(404|Access Denied|غير مسموح|الوصول مرفوض)$/.test(title)) {
    throw new Error(`Unexpected page at ${path}: ${title}`);
  }
}

async function capture(name) {
  await evaluate("document.fonts.ready.then(() => true)");
  const image = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  await writeFile(`${output}/${name}.png`, Buffer.from(image.data, "base64"));
}

async function login(persona) {
  await go("/login");
  await waitFor(`!![...document.querySelectorAll('button')].find(b => b.textContent.includes(${JSON.stringify(persona)}))`, "persona picker");
  const exists = await evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find(b => b.textContent.includes(${JSON.stringify(persona)}));
    if (!button) return false;
    button.click(); return true;
  })()`);
  if (!exists) throw new Error(`Demo persona button not found: ${persona}`);
  await waitFor("!!document.querySelector('.app-sidebar')", "authenticated shell");
  await delay(700);
}

async function toggleLanguage() {
  await evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find(b =>
      ['Switch language', 'تغيير اللغة'].includes(b.getAttribute('aria-label')));
    if (!button) throw new Error('Language switcher missing');
    button.click();
  })()`);
  await delay(1200);
}

async function assertCampusIdentity() {
  await evaluate("document.fonts.ready.then(() => true)");
  const identity = await evaluate(`({
    lang: document.documentElement.lang,
    font: getComputedStyle(document.body).fontFamily.replaceAll('"', ''),
    loadedFonts: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replaceAll('"', '')),
    logos: [...document.querySelectorAll('[data-campus-brand] img')].map(i => ({
      path: new URL(i.src).pathname, loaded: i.complete && i.naturalWidth > 0
    }))
  })`);
  if (!identity.logos.length || identity.logos.some(i => !i.loaded)) throw new Error("Campus logo failed to load");
  const expectedFont = identity.lang.startsWith("ar") ? "Cairo" : "Inter";
  if (!identity.font.startsWith(expectedFont) || !identity.loadedFonts.includes(expectedFont)) {
    throw new Error(`Approved ${expectedFont} typeface did not load: ${JSON.stringify(identity)}`);
  }
  return identity;
}

async function setLocale(locale) {
  if (await evaluate("document.documentElement.lang") !== locale) await toggleLanguage();
  await waitFor(`document.documentElement.lang === ${JSON.stringify(locale)}`, `${locale} locale`);
}

async function auditSurface(persona, path, width, { screenshot = true } = {}) {
  await viewport(width, width < 768 ? 844 : 1000);
  await go(path);
  await waitFor("!document.querySelector('main [aria-busy=\"true\"]')", `data settled ${path}`);
  if (path.startsWith("/academic/reports")) {
    await waitFor(
      "!Array.from(document.querySelectorAll('main [role=\"status\"]')).some((status) => /loading|جارٍ/i.test(status.textContent || ''))",
      "report catalog loaded",
    );
  }
  const metrics = await evaluate(`({
    width: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
    lang: document.documentElement.lang,
    title: document.querySelector('h1')?.textContent,
    mainCount: document.querySelectorAll('main').length,
    alerts: [...document.querySelectorAll('main [role="alert"]')].map(e => e.textContent?.trim()),
    brokenImages: [...document.querySelectorAll('main img')].filter(i => i.complete && !i.naturalWidth).length,
    unresolvedLabels: /\\b(?:management|studentList|page|roster|student|academic)\\.[A-Za-z]+/.test(document.querySelector('main')?.textContent ?? '')
  })`);
  if (metrics.scroll > metrics.width) {
    const layout = await evaluate(`([...document.querySelectorAll('main *')].filter(e => {
      const r=e.getBoundingClientRect(); return r.width && (r.right>document.documentElement.clientWidth+1 || r.left < -1);
    }).slice(0,12).map(e=>({tag:e.tagName,classes:e.className,width:e.getBoundingClientRect().width,
      display:getComputedStyle(e).display,direction:getComputedStyle(e).flexDirection,minWidth:getComputedStyle(e).minWidth})))`);
    throw new Error(`Horizontal overflow ${persona} ${path} at ${width}: ${metrics.scroll}; ${JSON.stringify(layout)}`);
  }
  if (metrics.mainCount !== 1 || metrics.alerts.length || metrics.brokenImages || metrics.unresolvedLabels) {
    throw new Error(`Unusable academic surface ${persona} ${path}: ${JSON.stringify(metrics)}`);
  }
  results.push({ persona, path, viewport: width, ...metrics });
  if (screenshot) await capture(`${persona}-${metrics.lang}-${path.replaceAll(/[^a-zA-Z0-9]/g, "-")}-${width}`);
}

async function auditTeacherDetails() {
  const calendarMonthPath = "/calendar?view=month&date=2026-11-18";
  await go(calendarMonthPath);
  await waitFor("!!document.querySelector('.calendar-month-view')", "calendar month grid");
  const monthDates = await evaluate(`Array.from(
    document.querySelectorAll('.calendar-month-view [data-calendar-date]'),
    (day) => day.getAttribute('data-calendar-date')
  )`);
  if (monthDates.join(",") !== [...monthDates].sort().join(",") || monthDates.length < 28) {
    throw new Error(`Calendar month cells are not chronological: ${JSON.stringify(monthDates.slice(0, 7))}`);
  }
  await evaluate(`(() => {
    const next = [...document.querySelectorAll('.calendar-navigation-control button[aria-label]')]
      .find((button) => /next|التالي/i.test(button.getAttribute('aria-label') || ''));
    if (!next) throw new Error('Calendar next-month control is missing');
    next.click();
  })()`);
  await waitFor("new URLSearchParams(location.search).get('date') === '2026-12-18'", "calendar next month");

  // Navigate to actual seeded sessions; this is test-fixture context, not UI data.
  await go("/timetable?view=day&date=2025-09-08");
  await waitFor("!!document.querySelector('.scheduled-session-card')", "seeded teaching session");
  await evaluate("document.querySelector('.scheduled-session-card').click()");
  await waitFor("!!document.querySelector('[role=\"dialog\"] dl')", "session details");
  const openedRoster = await evaluate(`(() => {
    const button = [...document.querySelectorAll('[role="dialog"] button')].find(b => /attendance|الحضور/i.test(b.textContent));
    if (!button) return false;
    button.click(); return true;
  })()`);
  if (!openedRoster) throw new Error("Teacher attendance entry point missing");
  await waitFor("location.pathname.endsWith('/attendance')", "attendance roster");
  await waitFor("!!document.querySelector('.attendance-roster-table')", "attendance rows");
  const rosterPath = await evaluate("location.pathname");
  await go("/grades/manage");
  const gradebookPath = await evaluate("document.querySelector('a[href^=\"/grades/manage/\"]')?.getAttribute('href')");
  if (!gradebookPath) throw new Error("Teacher gradebook entry point missing");
  await go("/content/manage");
  await evaluate("document.querySelector('.content-offering-grid button')?.click()");
  await waitFor("new URLSearchParams(location.search).has('offering')", "content offering");
  const contentPath = await evaluate("location.pathname + location.search");
  const paths = [
    calendarMonthPath,
    "/calendar?view=week&date=2026-11-18",
    "/calendar?view=day&date=2026-11-18",
    "/timetable?view=agenda&date=2025-09-08",
    rosterPath,
    "/assignments/manage", "/assessments/manage",
    gradebookPath, contentPath,
    "/assignments/manage/new", "/assessments/manage/new",
  ];
  for (const locale of ["ar", "en"]) {
    await setLocale(locale);
    for (const width of [390, 768, 1440]) {
      for (const path of paths) await auditSurface("teacher", path, width);
    }
  }
  // Changing a roster selection without saving must update the UI safely.
  await auditSurface("teacher", rosterPath, 768, { screenshot: false });
  const changed = await evaluate(`(() => {
    const select = document.querySelector('.attendance-roster-table select:not(:disabled)');
    if (!select) return false;
    const original = select.value;
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(select, original === 'present' ? 'late' : 'present');
    select.dispatchEvent(new Event('change', {bubbles: true}));
    return {original};
  })()`);
  if (changed) {
    const enabled = await evaluate("!document.querySelector('.attendance-save-button').disabled");
    if (!enabled) throw new Error("Attendance edit did not enable save");
    results.push({ persona: "teacher", path: rosterPath, action: "unsaved-status-change", saveEnabled: true });
    // Deliberately do not save or write academic data.
  }
}

const results = [];
try {
  await connect();
  await viewport(1440);
  // Locale selection is the app's supported public preference, not identity.
  await cdp("Page.addScriptToEvaluateOnNewDocument", {
    source: "if (!localStorage.getItem('education-template:locale')) localStorage.setItem('education-template:locale', 'ar');",
  });
  if (process.argv.includes("--identity")) {
    await go("/login");
    const identity = await assertCampusIdentity();
    const authBrand = await evaluate(`(() => {
      const story = document.querySelector('.auth-story');
      const emblem = story?.querySelector('.auth-story-emblem img');
      return {
        title: story?.querySelector('.auth-story-wordmark')?.textContent?.trim(),
        titleDirection: story?.querySelector('.auth-story-wordmark')?.getAttribute('dir'),
        caption: story?.querySelector('.auth-story-caption')?.textContent?.trim(),
        emblem: emblem ? new URL(emblem.src).pathname : null,
        emblemLoaded: !!emblem?.complete && emblem.naturalWidth > 0,
        rasterWordmark: !!story?.querySelector('.campus-brand-wordmark')
      };
    })()`);
    if (
      !identity.logos.some(i => i.path === "/brand/campus-mark-light.png") ||
      authBrand.title !== "منصة كامبس التعليمية" ||
      authBrand.titleDirection !== "rtl" ||
      authBrand.caption !== "Campus Education Platform" ||
      !authBrand.emblemLoaded || authBrand.rasterWordmark
    ) {
      throw new Error("Arabic sign-in brand lockup is missing or unclear: " + JSON.stringify(authBrand));
    }
    results.push({ path: "/login", authBrand });
    for (const width of [360, 390, 430, 768, 1024, 1440]) {
      await viewport(width, width < 768 ? 844 : 1000);
      const auth = await evaluate(`({
        width: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
        storyHidden: getComputedStyle(document.querySelector('.auth-story')).display === 'none',
        cardWidth: document.querySelector('.auth-card').getBoundingClientRect().width
      })`);
      if (auth.scroll > auth.width || (width <= 1023 && (!auth.storyHidden || auth.cardWidth < Math.min(300, width - 48)))) {
        throw new Error("Unusable login layout: " + JSON.stringify({ viewport: width, ...auth }));
      }
      results.push({ path: "/login", viewport: width, ...auth });
      if (width === 390) await capture("login-ar-mobile");
      if (width === 1440) await capture("login-ar-desktop");
    }
    await viewport(1440);
    results.push({ path: "/login", identity });
  }
  await login("Tariq Teacher");
  if (process.argv.includes("--identity")) results.push({ persona: "teacher", identity: await assertCampusIdentity() });
  await capture("teacher-dashboard-desktop");
  for (const path of ["/timetable", "/assignments/manage", "/assessments/manage", "/grades/manage", "/content/manage"]) {
    await go(path);
    const title = await evaluate("document.querySelector('h1')?.textContent");
    results.push({ persona: "teacher", path, title });
    await capture(`teacher-${path.replaceAll("/", "-").slice(1)}-desktop`);
  }
  if (process.argv.includes("--batch2")) await auditTeacherDetails();
  // Exercise administrative Batch 3 surfaces with the real local demo admin,
  // then return to a student for the read-only surface checks below.
  if (process.argv.includes("--batch3")) {
    await evaluate("document.querySelector('.app-signout').click()");
    await waitFor("location.pathname === '/login'", "teacher sign out");
    await delay(350);
    await login("Amal Admin");
    const paths = [
      "/admin/users",
      "/academic/announcements/manage",
      "/notifications",
      "/academic/reports",
      "/admin/settings",
      "/admin/support",
    ];
    for (const locale of ["ar", "en"]) {
      await setLocale(locale);
      for (const width of [390, 768, 1440]) {
        for (const path of paths) {
          await auditSurface("admin", path, width, { screenshot: width !== 768 });
        }
      }
    }
    await evaluate("document.querySelector('.app-signout').click()");
    await waitFor("location.pathname === '/login'", "admin sign out");
    await delay(350);
  } else {
    // Use real sign-out; never inject a session or a test credential.
    await evaluate("document.querySelector('.app-signout').click()");
    await waitFor("location.pathname === '/login'", "sign out");
    await delay(350);
  }
  await login("Sami Student");
  const originalLocale = await evaluate("document.documentElement.lang");
  if (originalLocale !== "ar") await toggleLanguage();
  await waitFor("document.documentElement.lang === 'ar'", "Arabic locale");
  if (process.argv.includes("--identity")) results.push({ persona: "student", identity: await assertCampusIdentity() });
  for (const width of process.argv.includes("--quick") ? [390, 1440] : [360, 390, 430, 768, 1024, 1440]) {
    await viewport(width, width < 768 ? 844 : 1000);
    for (const path of ["/", "/timetable", "/calendar?view=month&date=2026-11-18", "/attendance", "/assignments", "/assessments", "/grades", "/content", "/notifications", "/support"]) {
      await go(path);
      const metrics = await evaluate(`({
        width: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
        lang: document.documentElement.lang,
        title: document.querySelector('h1')?.textContent,
        mainCount: document.querySelectorAll('main').length,
        bodyError: !!document.querySelector('[data-app-fatal-error]')
      })`);
      results.push({ persona: "student", path, viewport: width, ...metrics });
      if (metrics.scroll > metrics.width) throw new Error(`Horizontal overflow: ${width}px ${path}: ${metrics.scroll}>${metrics.width}`);
      if (metrics.mainCount !== 1) throw new Error(`Expected one main landmark: ${path}`);
      if (width === 390 || width === 1440) {
        await capture(`student-${path === "/" ? "dashboard" : path.replaceAll("/", "-").slice(1)}-${width}`);
      }
      if (width === 390 && ["/assignments", "/assessments", "/grades"].includes(path)) {
        const href = await evaluate(`document.querySelector('.campus-page a[href^="${path}/"]')?.getAttribute('href')`);
        if (href) {
          await go(href);
          const heading = await evaluate("document.querySelector('h1')?.textContent");
          results.push({ persona: "student", path: href, viewport: width, detail: true, title: heading });
          await capture(`student-${path.slice(1)}-detail-${width}`);
        }
      }
      if (width === 390 && path === "/content") {
        const offeringButton = await evaluate(`(() => {
          const button = document.querySelector('.content-offering-grid button');
          if (!button) return false;
          button.click(); return true;
        })()`);
        if (offeringButton) {
          await delay(700);
          const href = await evaluate("document.querySelector('.batch7-resource-row h2 a')?.getAttribute('href')");
          if (href) {
            await go(href);
            results.push({ persona: "student", path: href, viewport: width, detail: true });
            await capture("student-content-detail-390");
          }
        }
      }
    }
  }
  if (process.argv.includes("--batch2")) {
    await setLocale("en");
    for (const width of [390, 768, 1440]) {
      for (const path of ["/timetable?view=agenda&date=2025-09-08", "/attendance", "/assignments", "/assessments", "/grades", "/content", "/support"]) {
        await auditSurface("student", path, width);
      if (path.startsWith("/calendar")) {
        const canCreate = await evaluate("!!document.querySelector('.calendar-primary-action')");
        if (canCreate) throw new Error("Read-only student unexpectedly sees calendar creation action");
      }
      }
    }
  }
  if (process.argv.includes("--batch5")) {
    for (const locale of ["ar", "en"]) {
      await setLocale(locale);
      for (const width of [390, 768, 1440]) {
        for (const path of ["/academic-profile", "/attendance/report"]) {
          await auditSurface("student", path, width);
          if (path === "/attendance/report") {
            const opened = await evaluate(`(() => {
              const summary = document.querySelector(".own-report-summary");
              if (summary) return true;
              const offering = document.querySelector(".own-report-controls button[aria-pressed]");
              if (!offering) return false;
              offering.click();
              return true;
            })()`);
            if (opened) {
              await waitFor("!!document.querySelector('.own-report-summary')", "own attendance summary");
              const layout = await evaluate(`({
                width: document.documentElement.clientWidth,
                scroll: document.documentElement.scrollWidth,
                mobileCards: document.querySelector('.own-report-mobile-list')
                  ? getComputedStyle(document.querySelector('.own-report-mobile-list')).display : "not-rendered",
                desktopTable: document.querySelector('.own-report-table-wrap')
                  ? getComputedStyle(document.querySelector('.own-report-table-wrap')).display : "not-rendered"
              })`);
              if (layout.scroll > layout.width) throw new Error(`Horizontal overflow in attendance report at ${width}px: ${JSON.stringify(layout)}`);
              const hasSessions = layout.mobileCards !== "not-rendered";
              if (hasSessions && width < 768 && (layout.mobileCards === "none" || layout.desktopTable !== "none")) {
                throw new Error("Attendance report did not switch to its mobile session cards: " + JSON.stringify({ width, ...layout }));
              }
              if (hasSessions && width >= 768 && layout.mobileCards !== "none") {
                throw new Error("Attendance report unexpectedly shows duplicate mobile cards on desktop: " + JSON.stringify({ width, ...layout }));
              }
              await capture(`batch5-attendance-report-${locale}-${width}`);
              results.push({ persona: "student", path, locale, viewport: width, selectedOffering: true, ...layout });
            } else {
              results.push({ persona: "student", path, locale, viewport: width, selectedOffering: false });
            }
          }
        }
      }
    }
  }
  if (process.argv.includes("--batch6")) {
    for (const locale of ["ar", "en"]) {
      await setLocale(locale);
      for (const width of [390, 768, 1440]) {
        for (const path of ["/assignments", "/assessments", "/grades", "/academic-record"]) {
          await auditSurface("student", path, width);
          if (path === "/academic-record") {
            const layout = await evaluate(`({
              width: document.documentElement.clientWidth,
              scroll: document.documentElement.scrollWidth,
              mobileList: document.querySelector('.academic-record-mobile-list')
                ? getComputedStyle(document.querySelector('.academic-record-mobile-list')).display : "not-rendered",
              table: document.querySelector('.academic-record-table-wrap')
                ? getComputedStyle(document.querySelector('.academic-record-table-wrap')).display : "not-rendered"
            })`);
            if (layout.scroll > layout.width) {
              throw new Error(`Academic record overflow at ${width}px: ${JSON.stringify(layout)}`);
            }
            if (width < 768 && (layout.mobileList === "none" || layout.table !== "none")) {
              throw new Error(`Academic record did not switch to its phone layout: ${JSON.stringify(layout)}`);
            }
            if (width >= 768 && (layout.mobileList !== "none" || layout.table === "none")) {
              throw new Error(`Academic record table layout is not visible: ${JSON.stringify(layout)}`);
            }
            results.push({ persona: "student", path, locale, viewport: width, ...layout });
          }
        }
      }
    }
  }
  if (process.argv.includes("--batch7")) {
    for (const locale of ["ar", "en"]) {
      await setLocale(locale);
      for (const width of [390, 768, 1440]) {
        await auditSurface("student", "/content", width);
        const selected = await evaluate(`(() => {
          const button = document.querySelector('.content-offering-grid button');
          if (!button) return false;
          button.click();
          return true;
        })()`);
        if (!selected) {
          results.push({ persona: "student", path: "/content", locale, viewport: width, offeringAvailable: false });
          continue;
        }
        await waitFor("new URLSearchParams(location.search).has('offering')", "selected learning offering");
        await waitFor("!document.querySelector('main [aria-busy=\"true\"]')", "learning resources loaded");
        const selectedPath = await evaluate("location.pathname + location.search");
        await auditSurface("student", selectedPath, width);

        const resourcePath = await evaluate("document.querySelector('.batch7-resource-row h2 a')?.getAttribute('href')");
        if (resourcePath) {
          await go(resourcePath);
          await waitFor("!!document.querySelector('.batch7-resource-detail-card')", "learning resource detail");
          const detailPath = await evaluate("location.pathname + location.search");
          await auditSurface("student", detailPath, width);
          await go(selectedPath);
        }

        const searched = await evaluate(`(() => {
          const input = document.querySelector('#learning-resource-search');
          const form = input?.closest('form');
          if (!input || !form) return false;
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
          if (!setter) return false;
          setter.call(input, 'lesson');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          form.requestSubmit();
          return true;
        })()`);
        if (!searched) throw new Error("Learning-resource search form is missing");
        await waitFor("new URLSearchParams(location.search).get('q') === 'lesson'", "resource search query");
        await waitFor("!document.querySelector('main [aria-busy=\"true\"]')", "filtered resources loaded");

        const filtered = await evaluate(`(() => {
          const buttons = [...document.querySelectorAll('.batch7-resource-filters button')];
          const fileFilter = buttons.find((button) => button.getAttribute('aria-pressed') === 'false' && button !== buttons[0]);
          if (!fileFilter) return false;
          fileFilter.click();
          return true;
        })()`);
        if (!filtered) throw new Error("Learning-resource type filter is missing");
        await waitFor("new URLSearchParams(location.search).get('contentType') === 'file'", "file resource filter");
        await waitFor("!document.querySelector('main [aria-busy=\"true\"]')", "type-filtered resources loaded");
        const filterState = await evaluate(`({
          width: document.documentElement.clientWidth,
          scroll: document.documentElement.scrollWidth,
          query: new URLSearchParams(location.search).get('q'),
          contentType: new URLSearchParams(location.search).get('contentType'),
          alerts: [...document.querySelectorAll('main [role="alert"]')].map((el) => el.textContent?.trim())
        })`);
        if (filterState.scroll > filterState.width || filterState.alerts.length ||
          filterState.query !== 'lesson' || filterState.contentType !== 'file') {
          throw new Error(`Learning-resource filters failed at ${width}px: ${JSON.stringify(filterState)}`);
        }
        results.push({ persona: "student", path: "/content", locale, viewport: width, ...filterState });
        await capture(`batch7-content-filtered-${locale}-${width}`);
      }
    }
  }
  await viewport(1440);
  if (originalLocale !== "ar") await toggleLanguage();
  await writeFile(`${output}/results.json`, JSON.stringify({ results, browserErrors, reportNetwork }, null, 2));
  console.log(JSON.stringify({ checked: results.length, browserErrors, reportNetwork, output }, null, 2));
  if (browserErrors.length) process.exitCode = 1;
} catch (error) {
  try { await capture("failure"); } catch { /* Original failure is authoritative. */ }
  await writeFile(`${output}/results.json`, JSON.stringify({ results, browserErrors, reportNetwork, error: error.message }, null, 2));
  console.error(error.message);
  process.exitCode = 1;
} finally {
  socket?.close();
  browser.kill("SIGTERM");
  await delay(300);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
