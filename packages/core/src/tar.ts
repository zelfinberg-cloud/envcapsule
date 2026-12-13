import { CapsuleError } from "./crypto/errors.js";
import { utf8Encode } from "./crypto/encoding.js";

export interface TarEntry { name: string; data: Uint8Array }

function octal(n: number, len: number): string { return n.toString(8).padStart(len - 1, "0") + "\0"; }

/** Deterministic ustar writer: sorted input order is preserved, mtime 0, uid/gid 0, mode 0644. */
export function writeTar(entries: TarEntry[]): Uint8Array {
  const blocks: Uint8Array[] = [];
  let total = 0;
  for (const e of entries) {
    const name = utf8Encode(e.name);
    if (name.length > 100) throw new CapsuleError("TAR_NAME_TOO_LONG", "Tar entry name too long: " + e.name);
    const h = new Uint8Array(512);
    h.set(name, 0);
    h.set(utf8Encode(octal(0o644, 8)), 100);
    h.set(utf8Encode(octal(0, 8)), 108);
    h.set(utf8Encode(octal(0, 8)), 116);
    h.set(utf8Encode(octal(e.data.length, 12)), 124);
    h.set(utf8Encode(octal(0, 12)), 136);
    h.set(utf8Encode("        "), 148);
    h[156] = 0x30;
    h.set(utf8Encode("ustar\u000000"), 257);
    let sum = 0;
    for (const b of h) sum += b;
    h.set(utf8Encode(sum.toString(8).padStart(6, "0") + "\0 "), 148);
    const pad = new Uint8Array((512 - (e.data.length % 512)) % 512);
    blocks.push(h, e.data, pad);
    total += 512 + e.data.length + pad.length;
  }
  blocks.push(new Uint8Array(1024));
  total += 1024;
  const out = new Uint8Array(total);
  let o = 0;
  for (const b of blocks) { out.set(b, o); o += b.length; }
  return out;
}

const str = (b: Uint8Array) => { const z = b.indexOf(0); return new TextDecoder().decode(z < 0 ? b : b.subarray(0, z)); };

/** Strict reader for regular-file ustar archives. Rejects links, devices, bad checksums and oversized input. */
export function readTar(bytes: Uint8Array, limits: { maxBytes?: number; maxEntries?: number } = {}): TarEntry[] {
  const maxBytes = limits.maxBytes ?? 512 * 1024 * 1024, maxEntries = limits.maxEntries ?? 200_000;
  if (bytes.length > maxBytes) throw new CapsuleError("BUNDLE_TOO_LARGE", "Capsule exceeds " + maxBytes + " bytes.");
  const out: TarEntry[] = [];
  let o = 0;
  while (o + 512 <= bytes.length) {
    const h = bytes.subarray(o, o + 512);
    if (h.every((b) => b === 0)) return out;
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i]!;
    const recorded = parseInt(str(h.subarray(148, 156)).trim(), 8);
    if (recorded !== sum) throw new CapsuleError("BAD_TAR", "Tar header checksum mismatch at offset " + o + ".");
    const type = h[156];
    if (type !== 0x30 && type !== 0) throw new CapsuleError("BAD_TAR", "Only regular files are allowed in a capsule.");
    const name = str(h.subarray(0, 100));
    const size = parseInt(str(h.subarray(124, 136)).trim() || "0", 8);
    if (!Number.isSafeInteger(size) || size < 0 || o + 512 + size > bytes.length) throw new CapsuleError("BAD_TAR", "Truncated tar entry " + name + ".");
    out.push({ name, data: bytes.slice(o + 512, o + 512 + size) });
    if (out.length > maxEntries) throw new CapsuleError("BUNDLE_TOO_LARGE", "Too many entries.");
    o += 512 + size + ((512 - (size % 512)) % 512);
  }
  throw new CapsuleError("BAD_TAR", "Missing end-of-archive marker.");
}
