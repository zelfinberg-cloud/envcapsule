import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, chmodSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { buildEnvManifest, checkpointHash, createCheckpoint, readFile, verifyChain } from "./capsule.js";
import { exportBundle, importBundle } from "./bundle.js";
import { CapsuleError } from "./crypto/errors.js";
import { generateKeyPair, publicKeyFromPrivate } from "./crypto/ed25519.js";
import { canonicalize, parseStrictJson, type JsonValue } from "./crypto/jcs.js";
import { CONFIG_SCHEMA, type Checkpoint, type ChunkStore, type InputFile, type ResumePlan, type VerifyReport } from "./types.js";
import { assertSafePath, DEFAULT_IGNORE, matchesAny, SECRET_FILE_PATTERNS } from "./util.js";

export const STORE_DIR = ".envcapsule";

export interface CapsuleConfig { schema: typeof CONFIG_SCHEMA; capsule_id: string; name: string; provider: string; ignore: string[]; resume: ResumePlan }

/** Content-addressed chunk store on disk: .envcapsule/chunks/ab/abcdef... */
export class FsChunkStore implements ChunkStore {
  constructor(private readonly dir: string) {}
  private p(h: string) { if (!/^[0-9a-f]{64}$/.test(h)) throw new CapsuleError("BAD_HASH", "Invalid chunk hash."); return join(this.dir, h.slice(0, 2), h); }
  has(h: string) { return existsSync(this.p(h)); }
  get(h: string) { const f = this.p(h); return existsSync(f) ? new Uint8Array(readFileSync(f)) : undefined; }
  put(h: string, b: Uint8Array) { const f = this.p(h); if (existsSync(f)) return; mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, b); }
  list() { if (!existsSync(this.dir)) return []; return readdirSync(this.dir).sort().flatMap((d) => readdirSync(join(this.dir, d)).sort()); }
}

const sd = (root: string, ...p: string[]) => join(root, STORE_DIR, ...p);
const writeJson = (f: string, v: unknown) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v, null, 2) + "\n"); };
const readJson = (f: string) => parseStrictJson(readFileSync(f), { maxBytes: 64 * 1024 * 1024, maxArrayLength: 200_000 }) as unknown;

export function isInitialized(root: string) { return existsSync(sd(root, "config.json")); }

export function initWorkspace(root: string, opts: { name?: string; provider?: string; capsuleId?: string; setup?: string[]; entrypoint?: string } = {}): CapsuleConfig {
  if (isInitialized(root)) throw new CapsuleError("ALREADY_INITIALIZED", "This workspace already has " + STORE_DIR + "/config.json.");
  const cfg: CapsuleConfig = { schema: CONFIG_SCHEMA, capsule_id: opts.capsuleId ?? randomUUID(), name: opts.name ?? (resolve(root).split(/[\\/]/).pop() || "workspace"), provider: opts.provider ?? "local", ignore: [], resume: { setup: opts.setup ?? [], entrypoint: opts.entrypoint ?? "", notes: [] } };
  writeJson(sd(root, "config.json"), cfg);
  ensureKey(root);
  writeFileSync(sd(root, ".gitignore"), "key.json\n");
  writeJson(sd(root, "task.json"), {});
  return cfg;
}

/** Signing key: ENVCAPSULE_SIGNING_KEY (base64url seed) wins; otherwise .envcapsule/key.json (0600, gitignored). */
export function ensureKey(root: string, env: NodeJS.ProcessEnv = process.env): string {
  if (env.ENVCAPSULE_SIGNING_KEY) return env.ENVCAPSULE_SIGNING_KEY.trim();
  const f = sd(root, "key.json");
  if (existsSync(f)) return (readJson(f) as { private_key: string }).private_key;
  const kp = generateKeyPair();
  writeJson(f, { alg: "Ed25519", private_key: kp.privateKey, public_key: kp.publicKey });
  try { chmodSync(f, 0o600); } catch { /* best effort on non-POSIX */ }
  return kp.privateKey;
}

export function loadConfig(root: string): CapsuleConfig {
  if (!isInitialized(root)) throw new CapsuleError("NOT_INITIALIZED", "Run envcapsule init first.");
  return readJson(sd(root, "config.json")) as CapsuleConfig;
}

export function loadCheckpoints(root: string): Checkpoint[] {
  const dir = sd(root, "checkpoints");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^\d{6}\.json$/.test(f)).sort().map((f) => readJson(join(dir, f)) as Checkpoint);
}

export const storeFor = (root: string) => new FsChunkStore(sd(root, "chunks"));

/** Walks the workspace in sorted order. Ignored paths are skipped; secret-looking files are never read and are recorded as redacted. */
export function scanWorkspace(root: string, ignore: string[] = []): { files: InputFile[]; redacted: string[]; skipped: string[] } {
  const pats = [...DEFAULT_IGNORE, ...ignore];
  const files: InputFile[] = [], redacted: string[] = [], skipped: string[] = [];
  const walk = (rel: string) => {
    for (const name of readdirSync(join(root, rel)).sort()) {
      const p = rel ? rel + "/" + name : name;
      const st = lstatSync(join(root, p));
      if (st.isSymbolicLink()) { skipped.push(p); continue; }
      if (st.isDirectory()) { if (!matchesAny(p, pats, true)) walk(p); continue; }
      if (!st.isFile() || matchesAny(p, pats)) continue;
      if (matchesAny(p, SECRET_FILE_PATTERNS)) { redacted.push(p); continue; }
      files.push({ path: assertSafePath(p), bytes: new Uint8Array(readFileSync(join(root, p))), executable: (st.mode & 0o111) !== 0 });
    }
  };
  walk("");
  return { files, redacted, skipped };
}

export function logCommand(root: string, cmd: string, exitCode: number | null, at: string) {
  loadConfig(root);
  const f = sd(root, "commands.jsonl");
  const prev = existsSync(f) ? readFileSync(f, "utf8") : "";
  writeFileSync(f, prev + canonicalize({ cmd, exit_code: exitCode, at }) + "\n");
}

export interface CheckpointOptions { label: string; at: string; provider?: string; runtimes?: Record<string, string>; platform?: string; envNames?: string[]; task?: JsonValue; env?: NodeJS.ProcessEnv }

export function checkpointWorkspace(root: string, o: CheckpointOptions) {
  const cfg = loadConfig(root);
  const chain = loadCheckpoints(root);
  const parent = chain[chain.length - 1] ?? null;
  const { files, redacted, skipped } = scanWorkspace(root, cfg.ignore);
  const cmdFile = sd(root, "commands.jsonl");
  const commands = existsSync(cmdFile) ? readFileSync(cmdFile, "utf8").split("\n").filter(Boolean).map((l) => parseStrictJson(l) as unknown as { cmd: string; exit_code: number | null; at: string }) : [];
  const taskFile = sd(root, "task.json");
  const task = o.task ?? (existsSync(taskFile) ? (readJson(taskFile) as JsonValue) : {});
  const environment = buildEnvManifest({ runtimes: o.runtimes ?? {}, platform: o.platform ?? "unknown", files, envNames: o.envNames ?? [], redactedFiles: redacted });
  const store = storeFor(root);
  const res = createCheckpoint({ capsule_id: cfg.capsule_id, name: cfg.name, label: o.label, created_at: o.at, provider: o.provider ?? cfg.provider, files, environment, task, commands, resume: cfg.resume }, parent, store, ensureKey(root, o.env));
  writeJson(sd(root, "checkpoints", String(res.checkpoint.seq).padStart(6, "0") + ".json"), res.checkpoint);
  rmSync(cmdFile, { force: true });
  return { ...res, skipped };
}

export function verifyWorkspace(root: string, trustedKeyIds?: string[]): VerifyReport {
  return verifyChain(loadCheckpoints(root), storeFor(root), trustedKeyIds ? { trustedKeyIds } : {});
}

export function exportWorkspace(root: string, out: string) {
  const res = exportBundle(loadCheckpoints(root), storeFor(root));
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, res.bytes);
  return res;
}

/**
 * Verifies a .capsule and recreates the workspace of the chosen checkpoint (default: latest) in an empty directory.
 * The capsule store is copied too, so the restored workspace can keep checkpointing. A fresh signing key is created there.
 */
export function restoreBundle(bytes: Uint8Array, dest: string, o: { verify: (b: Uint8Array) => VerifyReport; checkpoint?: number; provider?: string }) {
  const report = o.verify(bytes);
  if (!report.valid) throw Object.assign(new CapsuleError("VERIFY_FAILED", "Capsule failed verification: " + report.errors.map((e) => e.message).join("; ")), { report });
  if (existsSync(dest) && readdirSync(dest).length) throw new CapsuleError("DEST_NOT_EMPTY", "Restore target must be empty or not exist: " + dest);
  const { index, checkpoints, store } = importBundle(bytes);
  const seq = o.checkpoint ?? checkpoints[checkpoints.length - 1]!.seq;
  const cp = checkpoints.find((c) => c.seq === seq);
  if (!cp) throw new CapsuleError("NO_SUCH_CHECKPOINT", "Checkpoint " + seq + " is not in this capsule.");
  mkdirSync(dest, { recursive: true });
  const base = resolve(dest);
  for (const f of cp.files) {
    const target = resolve(base, assertSafePath(f.path));
    if (!target.startsWith(base + "/") && !target.startsWith(base + "\\")) throw new CapsuleError("UNSAFE_PATH", f.path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, readFile(f, store), { mode: f.mode });
  }
  const kept = checkpoints.filter((c) => c.seq <= seq);
  const fs = storeFor(dest);
  for (const c of kept) for (const f of c.files) for (const h of f.chunks) fs.put(h, store.get(h)!);
  for (const c of kept) writeJson(sd(dest, "checkpoints", String(c.seq).padStart(6, "0") + ".json"), c);
  writeJson(sd(dest, "config.json"), { schema: CONFIG_SCHEMA, capsule_id: index.capsule_id, name: index.name, provider: o.provider ?? "local", ignore: [], resume: cp.resume } satisfies CapsuleConfig);
  writeFileSync(sd(dest, ".gitignore"), "key.json\n");
  writeJson(sd(dest, "task.json"), cp.task);
  const key = ensureKey(dest, {});
  return { report, checkpoint: cp, files: cp.files.length, hash: checkpointHash(cp), publicKey: publicKeyFromPrivate(key) };
}
