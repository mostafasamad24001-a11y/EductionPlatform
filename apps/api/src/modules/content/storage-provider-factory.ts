/**
 * Storage Provider Factory for Content Module (Phase 1, Prompt 6).
 *
 * Lazy-initializes the configured StorageProvider and provides
 * a singleton accessor for the content module.
 */

import { createStorageProvider } from "@education-template/database";
import type { StorageProvider } from "@education-template/database";

let providerInstance: StorageProvider | null = null;

export function getStorageProvider(): StorageProvider {
  if (providerInstance === null) {
    providerInstance = createStorageProvider();
  }
  return providerInstance;
}
