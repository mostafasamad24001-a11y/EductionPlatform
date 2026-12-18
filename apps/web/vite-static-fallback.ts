import path from "node:path";

export function shouldReturnStatic404(
  pathname: string,
  staticFileExists: (pathname: string) => boolean,
): boolean {
  const normalizedPath = pathname.toLowerCase();
  const isWellKnownPath =
    normalizedPath === "/.well-known" ||
    normalizedPath.startsWith("/.well-known/");
  const isViteInternalPath =
    normalizedPath === "/api" ||
    normalizedPath.startsWith("/api/") ||
    normalizedPath.startsWith("/@") ||
    normalizedPath.startsWith("/src/") ||
    normalizedPath.startsWith("/node_modules/") ||
    normalizedPath.startsWith("/__");
  const isStaticResource = isWellKnownPath || path.posix.extname(pathname) !== "";

  return (
    !isViteInternalPath &&
    isStaticResource &&
    !staticFileExists(pathname)
  );
}
