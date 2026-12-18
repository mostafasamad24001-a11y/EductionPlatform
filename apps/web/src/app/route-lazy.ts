import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { clearChunkRecoveryMarker } from "./chunk-recovery";

type RouteModule = Record<string, unknown>;

type RouteComponent = ComponentType<Record<string, never>>;

/**
 * `lazyRouteModule` — the SINGLE lazy-loading strategy of the web app.
 *
 * Every route page behind `/` (except the eager allowlist documented in
 * `App.tsx`) is bound through this helper, which wraps `React.lazy` +
 * `Suspense`:
 *
 * - the underlying dynamic `import()` is issued once per route module and
 *   shared by every page exported from it;
 * - a successful load clears the chunk-recovery marker (the asset graph
 *   works again, future genuine failures may recover once);
 * - a failed load logs safe metadata only (export name + error name — no
 *   stack traces, tokens, or internal file paths) and rethrows unchanged so
 *   the route error boundary can classify it.
 */
export function lazyRouteModule(
  load: () => Promise<RouteModule>,
): (exportName: string) => LazyExoticComponent<RouteComponent> {
  let pending: Promise<RouteModule> | undefined;
  const loadModule = (): Promise<RouteModule> => (pending ??= load());

  return function route(exportName: string): LazyExoticComponent<RouteComponent> {
    return lazy(async () => {
      try {
        const module = await loadModule();
        const component = module[exportName];
        if (
          typeof component !== "function" &&
          (typeof component !== "object" || component === null)
        ) {
          throw new Error(
            `Route module export "${exportName}" is missing or is not a component.`,
          );
        }
        clearChunkRecoveryMarker();
        return { default: component as RouteComponent };
      } catch (error) {
        console.error("[route-lazy] dynamic import failed", {
          exportName,
          name: error instanceof Error ? error.name : typeof error,
        });
        throw error;
      }
    });
  };
}
