/**
 * Identifier generation.
 *
 * `crypto.randomUUID` is unavailable in non-secure browsing contexts, and the
 * Tauri webview is not guaranteed to be one on every platform, so v4 UUIDs are
 * assembled from `crypto.getRandomValues` instead. The random source is
 * injectable so tests can be deterministic.
 */

export type RandomBytes = (length: number) => Uint8Array;

export const cryptoRandomBytes: RandomBytes = (length) => {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
};

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

function byteToHex(byte: number): string {
  return HEX[byte] ?? '00';
}

/** RFC 4122 version 4 UUID. */
export function newId(random: RandomBytes = cryptoRandomBytes): string {
  const bytes = random(16);
  if (bytes.length < 16) throw new Error('Random source returned too few bytes.');

  // Set the version (4) and variant (10xx) bits.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, byteToHex);
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}

/** A counter-backed generator for tests that need stable identifiers. */
export function sequentialIds(prefix = 'id'): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `${prefix}-${next.toString().padStart(4, '0')}`;
  };
}
