const SIGNATURES = {
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  gif87: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61],
  gif89: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61],
  jpeg: [0xff, 0xd8, 0xff],
  ole: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1],
  zip: [0x50, 0x4b, 0x03, 0x04],
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d],
  riff: [0x52, 0x49, 0x46, 0x46],
  wave: [0x57, 0x41, 0x56, 0x45],
  id3: [0x49, 0x44, 0x33],
} as const;

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

function isMp3(bytes: Uint8Array): boolean {
  return startsWith(bytes, SIGNATURES.id3) ||
    (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0);
}

/** Verifies a bounded file prefix against the reserved, allowlisted MIME type. */
export function contentFileSignatureMatches(mimeType: string, bytes: Uint8Array): boolean {
  switch (mimeType) {
    case "application/pdf":
      return startsWith(bytes, SIGNATURES.pdf);
    case "application/msword":
    case "application/vnd.ms-powerpoint":
    case "application/vnd.ms-excel":
      return startsWith(bytes, SIGNATURES.ole);
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
      return startsWith(bytes, SIGNATURES.zip);
    case "image/png":
      return startsWith(bytes, SIGNATURES.png);
    case "image/jpeg":
      return startsWith(bytes, SIGNATURES.jpeg);
    case "image/gif":
      return startsWith(bytes, SIGNATURES.gif87) || startsWith(bytes, SIGNATURES.gif89);
    case "audio/mpeg":
      return isMp3(bytes);
    case "audio/wav":
      return startsWith(bytes, SIGNATURES.riff) &&
        bytes.length >= 12 &&
        bytes[8] === SIGNATURES.wave[0] &&
        bytes[9] === SIGNATURES.wave[1] &&
        bytes[10] === SIGNATURES.wave[2] &&
        bytes[11] === SIGNATURES.wave[3];
    default:
      return false;
  }
}
