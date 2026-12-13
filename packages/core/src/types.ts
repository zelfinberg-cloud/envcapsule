import type { JsonValue } from "./crypto/jcs.js";

export const CHECKPOINT_SCHEMA = "envcapsule.checkpoint.v1";
export const BUNDLE_SCHEMA = "envcapsule.bundle.v1";
export const CONFIG_SCHEMA = "envcapsule.config.v1";
/** Fixed chunk size. Identical chunks are stored once across files and checkpoints. */
export const CHUNK_SIZE = 64 * 1024;

export interface InputFile { path: string; bytes: Uint8Array; executable?: boolean }

export interface FileEntry {
  /** Relative POSIX path inside the workspace. */
  path: string;
  /** 420 (0644) or 493 (0755). */
  mode: 420 | 493;
  size: number;
  /** SHA-256 of the whole file. */
  sha256: string;
  /** Ordered SHA-256 hashes of the content-addressed chunks. */
  chunks: string[];
}

export interface EnvManifest {
  /** Runtime versions observed at checkpoint time, e.g. { node: "24.11.0" }. */
  runtimes: Record<string, string>;
  /** e.g. "linux-x64". Informational: restore never requires the same platform. */
  platform: string;
  /** Hashes of dependency lockfiles found in the workspace. */
  lockfiles: { path: string; sha256: string }[];
  /** Environment variable NAMES only. Values are never read into a capsule. */
  env_var_names: string[];
  /** Names that look like secrets; the receiving sandbox must supply them. */
  secret_names: string[];
  /** Workspace paths excluded by the secret rules (.env, *.pem, *.key ...). Contents never stored. */
  redacted_files: string[];
}

export interface CommandEntry { seq: number; cmd: string; exit_code: number | null; at: string }

export interface ResumePlan {
  /** Commands that rebuild what a capsule deliberately does not carry (dependencies, caches). */
  setup: string[];
  /** The command an agent or human runs to continue the task. */
  entrypoint: string;
  notes: string[];
}

export interface Signer { alg: "Ed25519"; key_id: string; public_key: string }

export interface Checkpoint {
  schema: typeof CHECKPOINT_SCHEMA;
  capsule_id: string;
  name: string;
  seq: number;
  /** Hash of the previous checkpoint (SHA-256 of its JCS form without signature), or null. */
  parent: string | null;
  label: string;
  created_at: string;
  /** Where the checkpoint was taken (free text, e.g. "e2b", "modal", "local-docker", "github-actions"). */
  provider: string;
  files: FileEntry[];
  environment: EnvManifest;
  /** Agent/task state: transcript, plan cursor, anything JSON. */
  task: JsonValue;
  /** Ordered command log (cumulative). */
  commands: CommandEntry[];
  resume: ResumePlan;
  signer: Signer;
  signature: string;
}

export interface ChunkStore {
  has(hash: string): boolean;
  get(hash: string): Uint8Array | undefined;
  put(hash: string, bytes: Uint8Array): void;
  list(): string[];
}

export class MemoryChunkStore implements ChunkStore {
  private readonly m = new Map<string, Uint8Array>();
  has(h: string) { return this.m.has(h); }
  get(h: string) { return this.m.get(h); }
  put(h: string, b: Uint8Array) { if (!this.m.has(h)) this.m.set(h, b); }
  list() { return [...this.m.keys()].sort(); }
}

export interface VerifyIssue { code: string; message: string; seq?: number; path?: string }

export interface VerifyReport {
  valid: boolean;
  capsule_id: string | null;
  checkpoints: { seq: number; hash: string; label: string; signature_ok: boolean; parent_ok: boolean; files_ok: boolean; key_id: string }[];
  chunks_checked: number;
  errors: VerifyIssue[];
}
