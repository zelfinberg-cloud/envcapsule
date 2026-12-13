import { buildDemoCapsules, checkpointHash, diffCheckpoints, exportBundle, keyId, DEMO_KEY, type DemoCapsule } from "@envcapsule/core";

const g = globalThis as unknown as { __ecapDemo?: DemoCapsule[] };

/** The three SIMULATED sample capsules, built deterministically in memory (no network, no database). */
export function demoCapsules(): DemoCapsule[] {
  g.__ecapDemo ??= buildDemoCapsules();
  return g.__ecapDemo;
}

export function getCapsule(id: string): DemoCapsule | undefined { return demoCapsules().find((c) => c.id === id); }

export function capsuleSummary(c: DemoCapsule) {
  const last = c.checkpoints[c.checkpoints.length - 1]!;
  const providers = [...new Set(c.checkpoints.map((x) => x.provider))];
  const bytes = last.files.reduce((n, f) => n + f.size, 0);
  return { id: c.id, name: c.name, summary: c.summary, agent: c.agent, checkpoints: c.checkpoints.length, files: last.files.length, bytes, providers, updated: last.created_at, head: checkpointHash(last), chunks: c.store.list().length, chunkRefs: c.chunkRefs };
}

export function capsuleDetail(c: DemoCapsule) {
  return c.checkpoints.map((cp, i) => {
    const d = diffCheckpoints(c.checkpoints[i - 1] ?? null, cp, c.store);
    return { seq: cp.seq, label: cp.label, created_at: cp.created_at, provider: cp.provider, hash: checkpointHash(cp), parent: cp.parent, key_id: cp.signer.key_id, files: cp.files.map((f) => ({ path: f.path, size: f.size, sha256: f.sha256, chunks: f.chunks.length })), environment: cp.environment, commands: cp.commands, resume: cp.resume, task: cp.task, diff: { summary: d.summary, unchanged: d.unchanged, changes: d.changes.map((ch) => ({ path: ch.path, status: ch.status, additions: ch.additions, deletions: ch.deletions, binary: !!ch.binary, lines: ch.lines ?? [] })) } };
  });
}
export type CheckpointView = ReturnType<typeof capsuleDetail>[number];

export function capsuleBundle(c: DemoCapsule): Uint8Array { return exportBundle(c.checkpoints, c.store).bytes; }

export const demoKeyId = keyId(DEMO_KEY.publicKey);
export const demoPublicKey = DEMO_KEY.publicKey;
