/**
 * Canonical UUID schema for schema-directory consumers.
 *
 * Repairs a broken relative import in `./file-metadata-types.ts`, which
 * resolves `./uid.schema` inside `src/schemas/`. Re-exports the single
 * source of truth defined in `src/uid.schema.ts` so there is exactly one
 * `uuid` definition in the shared package.
 */
export { uuid, type UUID } from "../uid.schema.js";
