#!/usr/bin/env node
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CapsuleError, diffCheckpoints, formatResume, parseStrictJson, planResume, verifyBundle, type JsonValue, type VerifyReport } from "@envcapsule/core";
import { checkpointWorkspace, exportWorkspace, initWorkspace, loadCheckpoints, loadConfig, logCommand, restoreBundle, storeFor, verifyWorkspace } from "@envcapsule/core/node";

export interface Io { out: (s: string) => void; err: (s: string) => void; cwd: string; color: boolean; env?: NodeJS.ProcessEnv; now?: () => string }
type Args = { _: string[]; flags: Record<string, string | boolean> };

export function parseArgs(argv: string[]): Args {
  const a: Args = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i]!;
    if (t === "--") { a._.push(...argv.slice(i + 1)); break; }
    if (t === "-m" && argv[i + 1] !== undefined) { a.flags.m = argv[++i]!; continue; }
    if (t.startsWith("--")) {
      const eq = t.indexOf("=");
      if (eq > 0) a.flags[t.slice(2, eq)] = t.slice(eq + 1);
      else if (argv[i + 1] !== undefined && !argv[i + 1]!.startsWith("--") && !["json", "run", "lines", "yes"].includes(t.slice(2))) a.flags[t.slice(2)] = argv[++i]!;
      else a.flags[t.slice(2)] = true;
    } else a._.push(t);
  }
  return a;
}

const HELP = "envcapsule - portable, signed workspace capsules for AI agents\n\n" +
  "Usage:\n" +
  "  envcapsule init [--name n] [--provider p] [--setup \"cmd\"] [--entrypoint \"cmd\"]\n" +
  "  envcapsule log --exit <code> -- <command...>   record a command in the ordered log\n" +
  "  envcapsule checkpoint [-m label] [--label l] [--task task.json] [--at ISO]\n" +
  "  envcapsule diff [from] [to] [--lines] [--json]\n" +
  "  envcapsule export [out.capsule]\n" +
  "  envcapsule verify [file.capsule] [--trust key_id[,key_id]] [--json]\n" +
  "  envcapsule restore <file.capsule> <dir> [--checkpoint n] [--trust key_id]\n" +
  "  envcapsule resume [--json] [--run --yes]\n\n" +
  "Capsules hold files, an environment manifest (names only, never secret values), task state,\n" +
  "an ordered command log and a resume plan. They do not capture running processes or memory.\n";

const SIGNED_BY_DEMO = "Signatures prove integrity. Pin who signed with --trust <key_id>.";

function runtimes(): Record<string, string> { return { node: process.versions.node }; }

export async function main(argv: string[], io: Io): Promise<number> {
  const a = parseArgs(argv);
  const cmd = a._.shift();
  const env = io.env ?? process.env;
  const now = io.now ?? (() => (env.SOURCE_DATE_EPOCH ? new Date(Number(env.SOURCE_DATE_EPOCH) * 1000).toISOString() : new Date().toISOString()));
  const json = a.flags.json === true;
  const str = (k: string) => (typeof a.flags[k] === "string" ? (a.flags[k] as string) : undefined);
  const trust = str("trust")?.split(",").map((s) => s.trim()).filter(Boolean);
  const printReport = (r: VerifyReport) => {
    if (json) { io.out(JSON.stringify(r, null, 2) + "\n"); return; }
    for (const c of r.checkpoints) io.out((c.signature_ok && c.parent_ok && c.files_ok ? "✓" : "✗") + " #" + c.seq + " " + c.hash.slice(0, 12) + " " + c.label + "  [" + c.key_id + "]\n");
    for (const e of r.errors) io.out("  " + e.code + (e.seq ? " (checkpoint " + e.seq + ")" : "") + (e.path ? " " + e.path : "") + ": " + e.message + "\n");
    io.out((r.valid ? "VALID" : "INVALID") + ": " + r.checkpoints.length + " checkpoint(s), " + r.chunks_checked + " chunk(s) checked. " + (trust ? "" : SIGNED_BY_DEMO) + "\n");
  };
  try {
    switch (cmd) {
      case undefined: case "help": case "--help": io.out(HELP); return 0;
      case "init": {
        const setup = str("setup");
        const cfg = initWorkspace(io.cwd, { ...(str("name") ? { name: str("name")! } : {}), ...(str("provider") ? { provider: str("provider")! } : {}), ...(setup ? { setup: setup.split("&&").map((s) => s.trim()) } : {}), ...(str("entrypoint") ? { entrypoint: str("entrypoint")! } : {}) });
        io.out("Initialized capsule " + cfg.name + " (" + cfg.capsule_id + ") in .envcapsule/\nThe signing key lives in .envcapsule/key.json (gitignored). Set ENVCAPSULE_SIGNING_KEY to use your own.\n");
        return 0;
      }
      case "log": {
        if (!a._.length) throw new CapsuleError("USAGE", "envcapsule log --exit <code> -- <command>");
        const exit = str("exit");
        logCommand(io.cwd, a._.join(" "), exit === undefined ? null : Number(exit), now());
        io.out("Logged: " + a._.join(" ") + "\n");
        return 0;
      }
      case "checkpoint": case "cp": {
        const label = str("label") ?? str("m") ?? a._.join(" ") ?? "";
        const taskPath = str("task");
        const task = taskPath ? (parseStrictJson(readFileSync(resolve(io.cwd, taskPath))) as JsonValue) : undefined;
        const r = checkpointWorkspace(io.cwd, { label: label || "checkpoint", at: str("at") ?? now(), runtimes: runtimes(), platform: process.platform + "-" + process.arch, envNames: Object.keys(env), env, ...(task !== undefined ? { task } : {}), ...(str("provider") ? { provider: str("provider")! } : {}) });
        if (json) { io.out(JSON.stringify({ seq: r.checkpoint.seq, hash: r.hash, ...r.stats }, null, 2) + "\n"); return 0; }
        io.out("Checkpoint #" + r.checkpoint.seq + " " + r.hash.slice(0, 12) + " \"" + r.checkpoint.label + "\"\n  " + r.stats.files + " file(s), " + r.stats.bytes + " bytes, " + r.stats.chunks_new + " new chunk(s), " + r.stats.chunks_reused + " reused\n");
        if (r.checkpoint.environment.redacted_files.length) io.out("  redacted (never stored): " + r.checkpoint.environment.redacted_files.join(", ") + "\n");
        if (r.skipped.length) io.out("  skipped symlinks: " + r.skipped.join(", ") + "\n");
        return 0;
      }
      case "diff": {
        const chain = loadCheckpoints(io.cwd);
        if (!chain.length) throw new CapsuleError("EMPTY", "No checkpoints yet.");
        const to = a._[1] ? Number(a._[1]) : a._[0] ? Number(a._[0]) : chain.length;
        const from = a._[1] ? Number(a._[0]) : to - 1;
        const B = chain.find((c) => c.seq === to), A = from >= 1 ? chain.find((c) => c.seq === from) ?? null : null;
        if (!B) throw new CapsuleError("NO_SUCH_CHECKPOINT", "Checkpoint " + to + " not found.");
        const d = diffCheckpoints(A, B, storeFor(io.cwd));
        if (json) { io.out(JSON.stringify(d, null, 2) + "\n"); return 0; }
        io.out("#" + (d.from ?? "∅") + " → #" + d.to + ": " + d.summary.added + " added, " + d.summary.modified + " modified, " + d.summary.removed + " removed (+" + d.summary.additions + " −" + d.summary.deletions + ")\n");
        for (const c of d.changes) {
          io.out("  " + ({ added: "A", removed: "D", modified: "M" } as const)[c.status] + " " + c.path + (c.binary ? " (binary)" : " +" + c.additions + " −" + c.deletions) + "\n");
          if (a.flags.lines && c.lines) for (const l of c.lines) if (l.op !== "eq") io.out("      " + (l.op === "add" ? "+ " : "- ") + l.text + "\n");
        }
        return 0;
      }
      case "export": {
        const cfg = loadConfig(io.cwd);
        const out = resolve(io.cwd, a._[0] ?? cfg.name + ".capsule");
        const r = exportWorkspace(io.cwd, out);
        io.out("Exported " + r.index.checkpoints.length + " checkpoint(s), " + r.index.chunks + " chunk(s), " + r.bytes.length + " bytes → " + out + "\nhead " + r.index.head + "\n");
        return 0;
      }
      case "verify": {
        const r = a._[0] ? verifyBundle(new Uint8Array(readFileSync(resolve(io.cwd, a._[0]))), trust ? { trustedKeyIds: trust } : {}) : verifyWorkspace(io.cwd, trust);
        printReport(r);
        return r.valid ? 0 : 1;
      }
      case "restore": {
        const [file, dir] = a._;
        if (!file || !dir) throw new CapsuleError("USAGE", "envcapsule restore <file.capsule> <dir>");
        const cpn = str("checkpoint");
        const r = restoreBundle(new Uint8Array(readFileSync(resolve(io.cwd, file))), resolve(io.cwd, dir), { verify: (b) => verifyBundle(b, trust ? { trustedKeyIds: trust } : {}), ...(cpn ? { checkpoint: Number(cpn) } : {}) });
        io.out("Verified and restored checkpoint #" + r.checkpoint.seq + " \"" + r.checkpoint.label + "\" (" + r.files + " files) into " + resolve(io.cwd, dir) + "\nNext: cd " + dir + " && envcapsule resume\n");
        return 0;
      }
      case "resume": {
        const v = verifyWorkspace(io.cwd, trust);
        if (!v.valid) { printReport(v); return 1; }
        const chain = loadCheckpoints(io.cwd);
        const plan = planResume(chain[chain.length - 1]!, { runtimes: runtimes(), envNames: Object.keys(env), workdir: io.cwd });
        if (json) io.out(JSON.stringify(plan, null, 2) + "\n"); else io.out(formatResume(plan));
        if (a.flags.run) {
          if (!a.flags.yes) { io.err("--run executes the setup and entrypoint commands from the capsule. Re-run with --run --yes after reading them.\n"); return 2; }
          for (const c of [...plan.setup, plan.entrypoint].filter(Boolean)) {
            io.out("$ " + c + "\n");
            const r = spawnSync(c, { cwd: io.cwd, shell: true, stdio: "inherit", env });
            if (r.status !== 0) { io.err("Command failed (" + r.status + "): " + c + "\n"); return r.status ?? 1; }
          }
        }
        return 0;
      }
      default: io.err("Unknown command " + cmd + "\n\n" + HELP); return 2;
    }
  } catch (e) {
    io.err("error: " + (e instanceof CapsuleError ? e.code + ": " : "") + (e as Error).message + "\n");
    return e instanceof CapsuleError && e.code === "VERIFY_FAILED" ? 1 : 2;
  }
}

const isMain = (() => { try { return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain) {
  main(process.argv.slice(2), { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s), cwd: process.cwd(), color: process.stdout.isTTY ?? false }).then((c) => { process.exitCode = c; });
}
