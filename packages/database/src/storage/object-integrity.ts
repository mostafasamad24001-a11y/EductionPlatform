import { createHash } from "node:crypto";

export interface ObjectDigest {
  /** Lowercase hexadecimal SHA-256 of the complete object bytes. */
  readonly sha256: string;
  /** Server-observed byte count; never the client-declared size. */
  readonly byteSize: number;
  /** First bytes of the object, used for bounded content-signature checks. */
  readonly prefix: Uint8Array;
}

/**
 * Hash byte material with SHA-256. Used for canonical support attachment bytes
 * that are already buffered under a hard size cap.
 */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Read a storage object once, under a hard byte cap, and derive both its
 * integrity digest and a bounded prefix in the same pass. The returned byte
 * count is authoritative for metadata comparison.
 */
export async function computeObjectDigest(
  stream: AsyncIterable<Uint8Array>,
  maxBytes: number,
  prefixBytes = 16,
): Promise<ObjectDigest> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error("Invalid object digest byte cap");
  }
  if (!Number.isSafeInteger(prefixBytes) || prefixBytes < 1 || prefixBytes > 4096) {
    throw new Error("Invalid object digest prefix length");
  }

  const hash = createHash("sha256");
  const prefix = new Uint8Array(prefixBytes);
  let prefixLength = 0;
  let byteSize = 0;

  for await (const chunk of stream) {
    if (!chunk || chunk.byteLength === 0) continue;
    byteSize += chunk.byteLength;
    if (byteSize > maxBytes) {
      throw new Error("Object exceeds the allowed size");
    }
    hash.update(chunk);
    if (prefixLength < prefixBytes) {
      const take = Math.min(prefixBytes - prefixLength, chunk.byteLength);
      prefix.set(chunk.subarray(0, take), prefixLength);
      prefixLength += take;
    }
  }

  return {
    sha256: hash.digest("hex"),
    byteSize,
    prefix: prefix.subarray(0, prefixLength),
  };
}
