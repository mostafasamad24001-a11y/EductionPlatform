/**
 * Single controlled reload path for the web application.
 *
 * Every full page reload that is triggered by application code (chunk-load
 * recovery, explicit "Reload" buttons) goes through this module so tests can
 * mock exactly one seam and so no other module calls `window.location.reload`
 * directly.
 */
export function reloadApplication(): void {
  window.location.reload();
}
