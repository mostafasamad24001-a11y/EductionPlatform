/**
 * Locale direction boot (Phase 2, Prompt 9).
 *
 * This used to be an inline <script> in index.html. Production CSP is
 * `script-src 'self'`, which blocks inline execution, so the RTL correction
 * silently never ran for Arabic users in production (a language-direction
 * flash on first paint). Serving it as a same-origin file lets `script-src
 * 'self'` allow it while keeping the classic, parse-blocking behaviour: the
 * head parser pauses until this has executed, so `documentElement.dir` is
 * already correct before the body paints.
 *
 * Keep this file byte-stable: it is loaded synchronously from <head>.
 */
(function () {
  try {
    var locale = localStorage.getItem("education-template:locale");
    if (locale === "ar") {
      document.documentElement.dir = "rtl";
      document.documentElement.lang = "ar";
    }
  } catch (e) {}
})();
