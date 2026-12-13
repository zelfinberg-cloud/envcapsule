import type { Checkpoint, EnvManifest } from "./types.js";

export interface ResumeCheck { level: "ok" | "warn" | "action"; message: string }
export interface ResumeReport { checkpoint: number; label: string; workdir: string; checks: ResumeCheck[]; setup: string[]; entrypoint: string; notes: string[]; task: unknown }

const major = (v: string) => v.replace(/^v/, "").split(".")[0] ?? v;

/** Compares the capsule's environment manifest with the current machine and returns an ordered resume plan. Never runs anything. */
export function planResume(cp: Checkpoint, here: { runtimes?: Record<string, string>; envNames?: string[]; workdir?: string } = {}): ResumeReport {
  const checks: ResumeCheck[] = [];
  const env: EnvManifest = cp.environment;
  for (const [k, v] of Object.entries(env.runtimes)) {
    const cur = here.runtimes?.[k];
    if (!cur) checks.push({ level: "warn", message: k + " " + v + " was used; it was not detected here." });
    else if (major(cur) !== major(v)) checks.push({ level: "warn", message: k + " major version differs: capsule " + v + ", here " + cur + "." });
    else checks.push({ level: "ok", message: k + " " + cur + " matches capsule " + v + "." });
  }
  const have = new Set(here.envNames ?? []);
  for (const n of env.secret_names) checks.push(have.has(n) ? { level: "ok", message: n + " is set." } : { level: "action", message: "Provide " + n + " (secret values are never stored in a capsule)." });
  for (const f of env.redacted_files) checks.push({ level: "action", message: "Recreate " + f + " (redacted at checkpoint time)." });
  for (const l of env.lockfiles) checks.push({ level: "ok", message: "Lockfile " + l.path + " restored (sha256 " + l.sha256.slice(0, 12) + ")." });
  return { checkpoint: cp.seq, label: cp.label, workdir: here.workdir ?? ".", checks, setup: cp.resume.setup, entrypoint: cp.resume.entrypoint, notes: [...cp.resume.notes, "Processes, memory, open sockets and kernel state are not captured: resume restarts work from files and the plan."], task: cp.task };
}

export function formatResume(r: ResumeReport): string {
  const icon = { ok: "✓", warn: "!", action: "→" } as const;
  const lines = ["Resume plan for checkpoint #" + r.checkpoint + " \"" + r.label + "\"", "", "Checks:"];
  for (const c of r.checks) lines.push("  " + icon[c.level] + " " + c.message);
  lines.push("", "Setup:");
  if (!r.setup.length) lines.push("  (none)");
  r.setup.forEach((s, i) => lines.push("  " + (i + 1) + ". " + s));
  lines.push("", "Entrypoint:", "  " + (r.entrypoint || "(none recorded)"), "", "Notes:");
  for (const n of r.notes) lines.push("  - " + n);
  return lines.join("\n") + "\n";
}
