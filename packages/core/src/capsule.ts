import { canonicalBytes, type JsonValue } from "./crypto/jcs.js";
import { artifactSha256, sha256Hex, withoutSignature } from "./crypto/hash.js";
import { concatBytes, utf8Encode } from "./crypto/encoding.js";
import { CapsuleError } from "./crypto/errors.js";
import { publicKeyFromPrivate, signBytes, verifyBytesSync } from "./crypto/ed25519.js";
import { CHECKPOINT_SCHEMA, CHUNK_SIZE, type Checkpoint, type ChunkStore, type CommandEntry, type EnvManifest, type FileEntry, type InputFile, type ResumePlan, type VerifyIssue, type VerifyReport } from "./types.js";
import { assertSafePath, isSecretName, LOCKFILES } from "./util.js";

const DOMAIN = utf8Encode(CHECKPOINT_SCHEMA + "\n");

export function keyId(publicKey: string): string { return "ed25519:" + sha256Hex(publicKey).slice(0, 16); }

/** Hash that identifies a checkpoint: SHA-256 over RFC 8785 JCS of the checkpoint without its signature. */
export function checkpointHash(cp: Checkpoint | Omit<Checkpoint, "signature">): string { return artifactSha256(cp as object); }

/** Splits files into fixed-size chunks, stores unseen chunks and returns sorted file entries. */
export function snapshotFiles(files: InputFile[], store: ChunkStore): { entries: FileEntry[]; chunksNew: number; chunksReused: number; bytes: number } {
  let chunksNew = 0, chunksReused = 0, bytes = 0;
  const seen = new Set<string>();
  const entries = files.map((f) => {
    const path = assertSafePath(f.path);
    if (seen.has(path)) throw new CapsuleError("DUPLICATE_PATH", "Duplicate path " + path);
    seen.add(path);
    const chunks: string[] = [];
    for (let o = 0; o < f.bytes.length; o += CHUNK_SIZE) {
      const part = f.bytes.subarray(o, o + CHUNK_SIZE);
      const h = sha256Hex(part);
      if (store.has(h)) chunksReused++; else { store.put(h, part.slice()); chunksNew++; }
      chunks.push(h);
    }
    bytes += f.bytes.length;
    const entry: FileEntry = { path, mode: f.executable ? 493 : 420, size: f.bytes.length, sha256: sha256Hex(f.bytes), chunks };
    return entry;
  });
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { entries, chunksNew, chunksReused, bytes };
}

export function buildEnvManifest(input: { runtimes?: Record<string, string>; platform?: string; files?: InputFile[]; envNames?: string[]; redactedFiles?: string[] }): EnvManifest {
  const names = [...new Set((input.envNames ?? []).filter((n) => /^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(n)))].sort().slice(0, 1000);
  const lockfiles = (input.files ?? []).filter((f) => LOCKFILES.includes(f.path.split("/").pop() ?? "")).map((f) => ({ path: f.path, sha256: sha256Hex(f.bytes) })).sort((a, b) => (a.path < b.path ? -1 : 1));
  const runtimes: Record<string, string> = {};
  for (const k of Object.keys(input.runtimes ?? {}).sort()) runtimes[k] = String(input.runtimes![k]);
  return { runtimes, platform: input.platform ?? "unknown", lockfiles, env_var_names: names, secret_names: names.filter(isSecretName), redacted_files: [...(input.redactedFiles ?? [])].sort() };
}

export interface CheckpointInput {
  capsule_id: string;
  name: string;
  label: string;
  created_at: string;
  provider: string;
  files: InputFile[];
  environment: EnvManifest;
  task?: JsonValue;
  /** New commands since the previous checkpoint; they are appended to the parent's log. */
  commands?: Omit<CommandEntry, "seq">[];
  resume?: Partial<ResumePlan>;
}

/** Creates and signs the next checkpoint in a chain. Pass the previous checkpoint as parent (or null). */
export function createCheckpoint(input: CheckpointInput, parent: Checkpoint | null, store: ChunkStore, privateKey: string) {
  if (parent && parent.capsule_id !== input.capsule_id) throw new CapsuleError("CAPSULE_MISMATCH", "Parent belongs to another capsule.");
  if (Number.isNaN(Date.parse(input.created_at))) throw new CapsuleError("INVALID_TIME", "created_at must be an ISO-8601 timestamp.");
  const snap = snapshotFiles(input.files, store);
  const prior = parent?.commands ?? [];
  const commands: CommandEntry[] = [...prior, ...(input.commands ?? []).map((c, i) => ({ seq: prior.length + i + 1, cmd: String(c.cmd), exit_code: c.exit_code ?? null, at: c.at }))];
  const publicKey = publicKeyFromPrivate(privateKey);
  const resume: ResumePlan = { setup: input.resume?.setup ?? parent?.resume.setup ?? [], entrypoint: input.resume?.entrypoint ?? parent?.resume.entrypoint ?? "", notes: input.resume?.notes ?? parent?.resume.notes ?? [] };
  const body: Omit<Checkpoint, "signature"> = {
    schema: CHECKPOINT_SCHEMA,
    capsule_id: input.capsule_id,
    name: input.name,
    seq: (parent?.seq ?? 0) + 1,
    parent: parent ? checkpointHash(parent) : null,
    label: input.label,
    created_at: input.created_at,
    provider: input.provider,
    files: snap.entries,
    environment: input.environment,
    task: input.task ?? parent?.task ?? {},
    commands,
    resume,
    signer: { alg: "Ed25519", key_id: keyId(publicKey), public_key: publicKey }
  };
  const signature = signBytes(concatBytes(DOMAIN, canonicalBytes(body)), privateKey);
  const checkpoint: Checkpoint = { ...body, signature };
  return { checkpoint, hash: checkpointHash(checkpoint), stats: { files: snap.entries.length, bytes: snap.bytes, chunks_new: snap.chunksNew, chunks_reused: snap.chunksReused } };
}

export function verifySignature(cp: Checkpoint): boolean {
  try {
    if (cp.signer?.alg !== "Ed25519" || keyId(cp.signer.public_key) !== cp.signer.key_id) return false;
    return verifyBytesSync(concatBytes(DOMAIN, canonicalBytes(withoutSignature(cp))), cp.signature, cp.signer.public_key);
  } catch { return false; }
}

/** Rebuilds a file from its chunks and checks every hash. */
export function readFile(entry: FileEntry, store: ChunkStore): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const h of entry.chunks) {
    const c = store.get(h);
    if (!c) throw new CapsuleError("MISSING_CHUNK", "Chunk " + h.slice(0, 12) + " of " + entry.path + " is missing.");
    if (sha256Hex(c) !== h) throw new CapsuleError("CHUNK_HASH_MISMATCH", "Chunk " + h.slice(0, 12) + " of " + entry.path + " does not match its hash.");
    parts.push(c);
  }
  const bytes = concatBytes(...parts);
  if (bytes.length !== entry.size || sha256Hex(bytes) !== entry.sha256) throw new CapsuleError("FILE_HASH_MISMATCH", entry.path + " does not match its recorded SHA-256.");
  return bytes;
}

/** Verifies an ordered chain: schema, signatures, trusted keys, parent links, safe paths, chunk and file hashes. */
export function verifyChain(checkpoints: Checkpoint[], store: ChunkStore, opts: { trustedKeyIds?: string[] } = {}): VerifyReport {
  const errors: VerifyIssue[] = [];
  const out: VerifyReport["checkpoints"] = [];
  const checked = new Set<string>();
  let prev: Checkpoint | null = null;
  for (const cp of checkpoints) {
    const seq = cp.seq;
    if (cp.schema !== CHECKPOINT_SCHEMA) errors.push({ code: "UNKNOWN_SCHEMA", message: "Unsupported schema " + String(cp.schema), seq });
    const signature_ok = verifySignature(cp);
    if (!signature_ok) errors.push({ code: "BAD_SIGNATURE", message: "Signature does not verify for checkpoint " + seq + ".", seq });
    if (opts.trustedKeyIds?.length && !opts.trustedKeyIds.includes(cp.signer?.key_id)) errors.push({ code: "UNTRUSTED_KEY", message: "Signed by " + cp.signer?.key_id + ", which is not in the trusted key list.", seq });
    const expectSeq = (prev?.seq ?? 0) + 1;
    const parent_ok = seq === expectSeq && cp.parent === (prev ? checkpointHash(prev) : null) && (!prev || prev.capsule_id === cp.capsule_id);
    if (!parent_ok) errors.push({ code: "BROKEN_CHAIN", message: "Checkpoint " + seq + " does not link to the previous checkpoint.", seq });
    let files_ok = true;
    for (const f of cp.files ?? []) {
      try {
        assertSafePath(f.path);
        for (const h of f.chunks) {
          if (checked.has(h)) continue;
          const c = store.get(h);
          if (!c) throw new CapsuleError("MISSING_CHUNK", "Missing chunk " + h.slice(0, 12));
          if (sha256Hex(c) !== h) throw new CapsuleError("CHUNK_HASH_MISMATCH", "Chunk " + h.slice(0, 12) + " was modified");
          checked.add(h);
        }
        readFile(f, store);
      } catch (e) {
        files_ok = false;
        errors.push({ code: e instanceof CapsuleError ? e.code : "FILE_ERROR", message: (e as Error).message, seq, path: f.path });
      }
    }
    out.push({ seq, hash: checkpointHash(cp), label: cp.label, signature_ok, parent_ok, files_ok, key_id: cp.signer?.key_id ?? "" });
    prev = cp;
  }
  if (!checkpoints.length) errors.push({ code: "EMPTY", message: "No checkpoints." });
  return { valid: errors.length === 0, capsule_id: checkpoints[0]?.capsule_id ?? null, checkpoints: out, chunks_checked: checked.size, errors };
}
