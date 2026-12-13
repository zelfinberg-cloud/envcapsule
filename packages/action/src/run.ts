import { appendFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkpointWorkspace, exportWorkspace, initWorkspace, isInitialized } from "@envcapsule/core/node";
import { verifyBundle } from "@envcapsule/core";
import { readFileSync } from "node:fs";

export interface ActionInputs { path: string; name: string; label: string; output: string; workspace: string; provider: string }

export function readInputs(env: NodeJS.ProcessEnv = process.env): ActionInputs {
  const get = (n: string, d: string) => (env["INPUT_" + n.toUpperCase()] ?? "").trim() || d;
  const workspace = env.GITHUB_WORKSPACE ?? process.cwd();
  const name = get("name", "workspace");
  return { path: get("path", "."), name, label: get("label", "CI " + (env.GITHUB_WORKFLOW ?? "run") + " #" + (env.GITHUB_RUN_NUMBER ?? "0")), output: get("output", join(env.RUNNER_TEMP ?? workspace, name + ".capsule")), workspace, provider: "github-actions" };
}

/** Checkpoints the workspace (initializing an ephemeral capsule if needed), exports and verifies the .capsule. */
export function run(inputs: ActionInputs, env: NodeJS.ProcessEnv = process.env, now = new Date().toISOString()) {
  const root = resolve(inputs.workspace, inputs.path);
  if (!existsSync(root)) throw new Error("Path not found: " + inputs.path);
  const fresh = !isInitialized(root);
  if (fresh) initWorkspace(root, { name: inputs.name, provider: inputs.provider });
  const cp = checkpointWorkspace(root, { label: inputs.label, at: now, provider: inputs.provider, runtimes: { node: process.versions.node }, platform: process.platform + "-" + process.arch, envNames: Object.keys(env), env });
  const out = resolve(inputs.workspace, inputs.output);
  const ex = exportWorkspace(root, out);
  const report = verifyBundle(new Uint8Array(readFileSync(out)));
  if (!report.valid) throw new Error("Exported capsule failed verification: " + report.errors.map((e) => e.message).join("; "));
  return { capsulePath: out, hash: cp.hash, seq: cp.checkpoint.seq, files: cp.stats.files, bytes: ex.bytes.length, keyId: cp.checkpoint.signer.key_id, ephemeralKey: fresh && !env.ENVCAPSULE_SIGNING_KEY };
}

export function writeOutputs(r: ReturnType<typeof run>, env: NodeJS.ProcessEnv = process.env) {
  const lines = ["capsule-path=" + r.capsulePath, "checkpoint-hash=" + r.hash, "checkpoint-seq=" + r.seq, "files=" + r.files, "key-id=" + r.keyId];
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, lines.join("\n") + "\n");
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, "### EnvCapsule\n\n| | |\n|---|---|\n| Checkpoint | #" + r.seq + " " + r.hash.slice(0, 12) + " |\n| Files | " + r.files + " |\n| Capsule | " + r.bytes + " bytes |\n| Signer | " + r.keyId + (r.ephemeralKey ? " (ephemeral key: integrity only; set ENVCAPSULE_SIGNING_KEY to pin identity)" : "") + " |\n");
}
