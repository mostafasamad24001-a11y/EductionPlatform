import { useEffect } from "react";
import { setNativeFileIdentity } from "./native-file-actions";

/**
 * Clears private, app-owned share files at startup and whenever the active
 * account or institution changes. The component intentionally renders nothing.
 */
export function NativeFileIdentityBoundary({
  identity,
}: {
  identity: string;
}): null {
  useEffect(() => {
    void setNativeFileIdentity(identity);
    return () => {
      void setNativeFileIdentity(null);
    };
  }, [identity]);

  return null;
}
