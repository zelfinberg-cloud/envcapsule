import { utf8DecodeStrict } from "./crypto/encoding.js";
import { readFile } from "./capsule.js";
import type { Checkpoint, ChunkStore, FileEntry } from "./types.js";

export type DiffLine = { op: "eq" | "add" | "del"; text: string };
export interface FileChange { path: string; status: "added" | "removed" | "modified"; before?: FileEntry; after?: FileEntry; lines?: DiffLine[]; binary?: boolean; additions: number; deletions: number }
export interface CheckpointDiff { from: number | null; to: number; changes: FileChange[]; unchanged: number; summary: { added: number; removed: number; modified: number; additions: number; deletions: number } }

const MAX_CELLS = 4_000_000;

/** Line diff via LCS. Returns null when the inputs are too large for an inline diff. */
export function lineDiff(a: string, b: string): DiffLine[] | null {
  const A = a === "" ? [] : a.replace(/\n$/, "").split("\n");
  const B = b === "" ? [] : b.replace(/\n$/, "").split("\n");
  if (A.length * B.length > MAX_CELLS) return null;
  const n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i]![j] = A[i] === B[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { out.push({ op: "eq", text: A[i]! }); i++; j++; }
    else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) out.push({ op: "del", text: A[i++]! });
    else out.push({ op: "add", text: B[j++]! });
  }
  while (i < n) out.push({ op: "del", text: A[i++]! });
  while (j < m) out.push({ op: "add", text: B[j++]! });
  return out;
}

function text(entry: FileEntry | undefined, store: ChunkStore): string | null {
  if (!entry) return "";
  if (entry.size > 512 * 1024) return null;
  const bytes = readFile(entry, store);
  if (bytes.includes(0)) return null;
  try { return utf8DecodeStrict(bytes); } catch { return null; }
}

/** File-level and line-level diff between two checkpoints (from = null means an empty workspace). */
export function diffCheckpoints(from: Checkpoint | null, to: Checkpoint, store: ChunkStore): CheckpointDiff {
  const a = new Map((from?.files ?? []).map((f) => [f.path, f]));
  const b = new Map(to.files.map((f) => [f.path, f]));
  const paths = [...new Set([...a.keys(), ...b.keys()])].sort();
  const changes: FileChange[] = [];
  let unchanged = 0;
  for (const p of paths) {
    const before = a.get(p), after = b.get(p);
    if (before && after && before.sha256 === after.sha256 && before.mode === after.mode) { unchanged++; continue; }
    const status = !before ? "added" : !after ? "removed" : "modified";
    const ta = text(before, store), tb = text(after, store);
    const lines = ta !== null && tb !== null ? lineDiff(ta, tb) : null;
    const change: FileChange = { path: p, status, additions: 0, deletions: 0 };
    if (before) change.before = before;
    if (after) change.after = after;
    if (lines) { change.lines = lines; change.additions = lines.filter((l) => l.op === "add").length; change.deletions = lines.filter((l) => l.op === "del").length; }
    else change.binary = true;
    changes.push(change);
  }
  const count = (s: string) => changes.filter((c) => c.status === s).length;
  return { from: from?.seq ?? null, to: to.seq, changes, unchanged, summary: { added: count("added"), removed: count("removed"), modified: count("modified"), additions: changes.reduce((n, c) => n + c.additions, 0), deletions: changes.reduce((n, c) => n + c.deletions, 0) } };
}
