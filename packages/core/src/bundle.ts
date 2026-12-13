import { canonicalize, parseStrictJson } from "./crypto/jcs.js";
import { utf8Encode } from "./crypto/encoding.js";
import { CapsuleError } from "./crypto/errors.js";
import { checkpointHash, verifyChain } from "./capsule.js";
import { readTar, writeTar, type TarEntry } from "./tar.js";
import { BUNDLE_SCHEMA, MemoryChunkStore, type Checkpoint, type ChunkStore, type VerifyReport } from "./types.js";

export interface BundleIndex { schema: typeof BUNDLE_SCHEMA; capsule_id: string; name: string; head: string; checkpoints: { seq: number; hash: string; label: string }[]; chunks: number }

const cpName = (seq: number) => "checkpoints/" + String(seq).padStart(6, "0") + ".json";

/** Writes a deterministic .capsule (ustar) with the index, every checkpoint and every referenced chunk exactly once. */
export function exportBundle(checkpoints: Checkpoint[], store: ChunkStore): { bytes: Uint8Array; index: BundleIndex } {
  if (!checkpoints.length) throw new CapsuleError("EMPTY", "Nothing to export: create a checkpoint first.");
  const hashes = [...new Set(checkpoints.flatMap((c) => c.files.flatMap((f) => f.chunks)))].sort();
  const last = checkpoints[checkpoints.length - 1]!;
  const index: BundleIndex = { schema: BUNDLE_SCHEMA, capsule_id: last.capsule_id, name: last.name, head: checkpointHash(last), checkpoints: checkpoints.map((c) => ({ seq: c.seq, hash: checkpointHash(c), label: c.label })), chunks: hashes.length };
  const entries: TarEntry[] = [{ name: "capsule.json", data: utf8Encode(canonicalize(index)) }];
  for (const c of checkpoints) entries.push({ name: cpName(c.seq), data: utf8Encode(canonicalize(c)) });
  for (const h of hashes) {
    const data = store.get(h);
    if (!data) throw new CapsuleError("MISSING_CHUNK", "Chunk " + h.slice(0, 12) + " is missing from the local store.");
    entries.push({ name: "chunks/" + h, data });
  }
  return { bytes: writeTar(entries), index };
}

export function importBundle(bytes: Uint8Array): { index: BundleIndex; checkpoints: Checkpoint[]; store: MemoryChunkStore } {
  const entries = readTar(bytes);
  const byName = new Map<string, Uint8Array>();
  for (const e of entries) {
    if (byName.has(e.name)) throw new CapsuleError("BAD_BUNDLE", "Duplicate entry " + e.name);
    if (!/^(capsule\.json|checkpoints\/\d{6}\.json|chunks\/[0-9a-f]{64})$/.test(e.name)) throw new CapsuleError("BAD_BUNDLE", "Unexpected entry " + JSON.stringify(e.name));
    byName.set(e.name, e.data);
  }
  const rawIndex = byName.get("capsule.json");
  if (!rawIndex) throw new CapsuleError("BAD_BUNDLE", "capsule.json is missing.");
  const index = parseStrictJson(rawIndex) as unknown as BundleIndex;
  if (index?.schema !== BUNDLE_SCHEMA || !Array.isArray(index.checkpoints)) throw new CapsuleError("BAD_BUNDLE", "Not an envcapsule.bundle.v1 archive.");
  const checkpoints = index.checkpoints.map((c) => {
    const raw = byName.get(cpName(Number(c.seq)));
    if (!raw) throw new CapsuleError("BAD_BUNDLE", "Checkpoint " + c.seq + " is missing.");
    return parseStrictJson(raw, { maxBytes: 64 * 1024 * 1024, maxArrayLength: 200_000 }) as unknown as Checkpoint;
  });
  const store = new MemoryChunkStore();
  for (const [name, data] of byName) if (name.startsWith("chunks/")) store.put(name.slice(7), data);
  return { index, checkpoints, store };
}

/** Full offline verification of a .capsule: archive structure, index, signatures, chain and every chunk. */
export function verifyBundle(bytes: Uint8Array, opts: { trustedKeyIds?: string[] } = {}): VerifyReport & { index: BundleIndex | null } {
  let imported;
  try { imported = importBundle(bytes); } catch (e) {
    return { valid: false, capsule_id: null, checkpoints: [], chunks_checked: 0, errors: [{ code: e instanceof CapsuleError ? e.code : "BAD_BUNDLE", message: (e as Error).message }], index: null };
  }
  const report = verifyChain(imported.checkpoints, imported.store, opts);
  imported.index.checkpoints.forEach((c, i) => {
    const actual = report.checkpoints[i]?.hash;
    if (actual && actual !== c.hash) report.errors.push({ code: "INDEX_MISMATCH", message: "Index hash for checkpoint " + c.seq + " does not match its content.", seq: c.seq });
  });
  if (report.checkpoints.length && imported.index.head !== report.checkpoints[report.checkpoints.length - 1]!.hash) report.errors.push({ code: "INDEX_MISMATCH", message: "Index head does not match the last checkpoint." });
  report.valid = report.errors.length === 0;
  return { ...report, index: imported.index };
}

/** Test/demo helper: flips one byte inside the first chunk so verification must fail. */
export function tamperBundle(bytes: Uint8Array): Uint8Array {
  const entries = readTar(bytes).map((e) => ({ name: e.name, data: e.data.slice() }));
  const target = entries.find((e) => e.name.startsWith("chunks/") && e.data.length > 0);
  if (!target) throw new CapsuleError("BAD_BUNDLE", "No chunk to tamper with.");
  target.data[0] = target.data[0]! ^ 0x01;
  return writeTar(entries);
}
