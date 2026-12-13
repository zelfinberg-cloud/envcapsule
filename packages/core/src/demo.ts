import { createCheckpoint, buildEnvManifest } from "./capsule.js";
import { keyPairFromSeed } from "./crypto/ed25519.js";
import { sha256Bytes } from "./crypto/hash.js";
import { utf8Encode } from "./crypto/encoding.js";
import type { JsonValue } from "./crypto/jcs.js";
import { MemoryChunkStore, type Checkpoint, type CommandEntry, type InputFile } from "./types.js";

/** Public demo key (seeded). It proves integrity of the SIMULATED sample capsules, never identity. */
export const DEMO_KEY = keyPairFromSeed(sha256Bytes(utf8Encode("envcapsule demo key - simulated data only")));

interface Step { label: string; at: string; provider: string; set: Record<string, string>; del?: string[]; commands: Omit<CommandEntry, "seq">[]; task: JsonValue }
interface DemoSpec { id: string; name: string; summary: string; agent: string; runtimes: Record<string, string>; setup: string[]; entrypoint: string; envNames: string[]; redacted: string[]; base: Record<string, string>; steps: Step[] }

const PARSER_V1 = ["export function parseCsv(text) {", "  return text.split(\"\\n\").map((line) => line.split(\",\"));", "}", ""].join("\n");
const PARSER_V2 = ["// Handles quoted fields and CRLF line endings.", "export function parseCsv(text) {", "  const rows = [];", "  for (const line of text.split(/\\r?\\n/)) {", "    if (line === \"\") continue;", "    rows.push(splitQuoted(line));", "  }", "  return rows;", "}", "", "function splitQuoted(line) {", "  const out = [];", "  let cur = \"\", quoted = false;", "  for (const ch of line) {", "    if (ch === '\"') quoted = !quoted;", "    else if (ch === \",\" && !quoted) { out.push(cur); cur = \"\"; }", "    else cur += ch;", "  }", "  out.push(cur);", "  return out;", "}", ""].join("\n");
const PARSER_V3 = PARSER_V2.replace("    if (ch === '\"') quoted = !quoted;", "    if (ch === '\"' && quoted && line[i + 1] === '\"') { cur += ch; i++; }\n    else if (ch === '\"') quoted = !quoted;").replace("for (const ch of line) {", "for (let i = 0; i < line.length; i++) {\n    const ch = line[i];");

const SPECS: DemoSpec[] = [
  {
    id: "atlas-csv-quoting", name: "atlas-csv-quoting", agent: "refactor-agent (simulated)",
    summary: "Fictional Atlas Ledger repo: an agent fixes quoted-field parsing. The sandbox expired mid-task and the work resumed elsewhere.",
    runtimes: { node: "24.11.0", pnpm: "10.34.6" }, setup: ["pnpm install --frozen-lockfile"], entrypoint: "pnpm test -- csv",
    envNames: ["CI", "HOME", "LEDGER_API_TOKEN", "NODE_ENV", "PATH"], redacted: [".env"],
    base: { "package.json": "{\n  \"name\": \"atlas-ledger\",\n  \"type\": \"module\",\n  \"scripts\": { \"test\": \"node --test\" }\n}\n", "pnpm-lock.yaml": "lockfileVersion: '9.0'\n# simulated lockfile\n", "src/csv.js": PARSER_V1, "test/csv.test.js": "import { parseCsv } from \"../src/csv.js\";\n// TODO: quoted fields\n", "README.md": "# Atlas Ledger (fictional)\n\nSimulated sample workspace.\n" },
    steps: [
      { label: "Repo cloned, failing test reproduced", at: "2026-12-10T09:00:00.000Z", provider: "e2b (simulated)", set: {}, commands: [{ cmd: "pnpm install --frozen-lockfile", exit_code: 0, at: "2026-12-10T08:58:10.000Z" }, { cmd: "pnpm test -- csv", exit_code: 1, at: "2026-12-10T08:59:30.000Z" }], task: { goal: "Parse quoted CSV fields correctly", plan: ["reproduce", "fix parser", "add tests", "open PR"], cursor: 1, transcript: [{ role: "user", text: "Quoted commas break the importer." }, { role: "agent", text: "Reproduced: 'a,\"b,c\"' yields 3 cells instead of 2." }] } },
      { label: "Parser rewritten for quotes and CRLF", at: "2026-12-10T09:24:00.000Z", provider: "e2b (simulated)", set: { "src/csv.js": PARSER_V2, "test/csv.test.js": "import { test } from \"node:test\";\nimport assert from \"node:assert/strict\";\nimport { parseCsv } from \"../src/csv.js\";\n\ntest(\"quoted commas\", () => {\n  assert.deepEqual(parseCsv('a,\"b,c\"'), [[\"a\", \"b,c\"]]);\n});\n" }, commands: [{ cmd: "pnpm test -- csv", exit_code: 0, at: "2026-12-10T09:23:40.000Z" }], task: { goal: "Parse quoted CSV fields correctly", plan: ["reproduce", "fix parser", "add tests", "open PR"], cursor: 2, transcript: [{ role: "agent", text: "Parser handles quotes and CRLF. Escaped quotes still pending." }] } },
      { label: "Resumed on local Docker: escaped quotes + tests", at: "2026-12-10T11:05:00.000Z", provider: "local-docker (simulated)", set: { "src/csv.js": PARSER_V3, "test/csv.test.js": "import { test } from \"node:test\";\nimport assert from \"node:assert/strict\";\nimport { parseCsv } from \"../src/csv.js\";\n\ntest(\"quoted commas\", () => {\n  assert.deepEqual(parseCsv('a,\"b,c\"'), [[\"a\", \"b,c\"]]);\n});\n\ntest(\"escaped quotes\", () => {\n  assert.deepEqual(parseCsv('\"say \"\"hi\"\"\"'), [['say \"hi\"']]);\n});\n", "CHANGELOG.md": "## Unreleased\n\n- CSV parser handles quoted fields, escaped quotes and CRLF.\n" }, commands: [{ cmd: "envcapsule restore atlas.capsule ./atlas", exit_code: 0, at: "2026-12-10T11:00:02.000Z" }, { cmd: "pnpm install --frozen-lockfile", exit_code: 0, at: "2026-12-10T11:01:15.000Z" }, { cmd: "pnpm test", exit_code: 0, at: "2026-12-10T11:04:40.000Z" }], task: { goal: "Parse quoted CSV fields correctly", plan: ["reproduce", "fix parser", "add tests", "open PR"], cursor: 3, transcript: [{ role: "agent", text: "Restored from capsule, re-ran setup, added escaped-quote test. Ready for PR." }] } }
    ]
  },
  {
    id: "nimbus-docs-migration", name: "nimbus-docs-migration", agent: "docs-agent (simulated)",
    summary: "Fictional Nimbus API docs: an agent migrates pages to a new frontmatter format on a hosted sandbox.",
    runtimes: { python: "3.12.7", uv: "0.6.2" }, setup: ["uv sync --frozen"], entrypoint: "uv run python scripts/migrate.py --resume",
    envNames: ["HOME", "NIMBUS_DOCS_KEY", "PATH"], redacted: [],
    base: { "uv.lock": "version = 1\n# simulated lockfile\n", "docs/auth.md": "Title: Authentication\n\nUse an API key.\n", "docs/rate-limits.md": "Title: Rate limits\n\n100 requests per minute.\n", "scripts/migrate.py": "# simulated migration script\nimport sys\nprint('migrating', sys.argv[1:])\n" },
    steps: [
      { label: "Inventory of 2 pages", at: "2026-12-11T14:00:00.000Z", provider: "modal (simulated)", set: {}, commands: [{ cmd: "uv sync --frozen", exit_code: 0, at: "2026-12-11T13:59:00.000Z" }], task: { goal: "Move docs to YAML frontmatter", cursor: { page: 0, of: 2 } } },
      { label: "auth.md migrated", at: "2026-12-11T14:12:00.000Z", provider: "modal (simulated)", set: { "docs/auth.md": "---\ntitle: Authentication\n---\n\nUse an API key.\n" }, commands: [{ cmd: "uv run python scripts/migrate.py docs/auth.md", exit_code: 0, at: "2026-12-11T14:11:00.000Z" }], task: { goal: "Move docs to YAML frontmatter", cursor: { page: 1, of: 2 } } }
    ]
  },
  {
    id: "harbor-flaky-test", name: "harbor-flaky-test", agent: "ci-agent (simulated)",
    summary: "Fictional Harbor service: a flaky timeout investigation handed from a laptop container to a CI runner.",
    runtimes: { node: "24.11.0" }, setup: ["npm ci"], entrypoint: "npm test -- --grep timeout",
    envNames: ["CI", "GITHUB_TOKEN", "PATH"], redacted: [".env.local"],
    base: { "package-lock.json": "{\n  \"lockfileVersion\": 3\n}\n", "src/retry.js": "export const TIMEOUT_MS = 50;\n", "test/retry.test.js": "// flaky under load\n" },
    steps: [
      { label: "Flake reproduced 3/20 runs", at: "2026-12-12T07:30:00.000Z", provider: "local-docker (simulated)", set: {}, commands: [{ cmd: "npm ci", exit_code: 0, at: "2026-12-12T07:20:00.000Z" }, { cmd: "for i in $(seq 20); do npm test; done", exit_code: 1, at: "2026-12-12T07:29:00.000Z" }], task: { goal: "Fix flaky retry timeout", hypothesis: "timeout too tight on shared runners" } },
      { label: "Timeout made configurable", at: "2026-12-12T07:48:00.000Z", provider: "local-docker (simulated)", set: { "src/retry.js": "export const TIMEOUT_MS = Number(process.env.RETRY_TIMEOUT_MS ?? 250);\n" }, commands: [{ cmd: "npm test", exit_code: 0, at: "2026-12-12T07:47:00.000Z" }], task: { goal: "Fix flaky retry timeout", hypothesis: "confirmed", next: "soak on CI" } },
      { label: "Soaked 200 runs on CI runner", at: "2026-12-12T09:10:00.000Z", provider: "github-actions (simulated)", set: { "test/retry.test.js": "// soak: 200/200 passed on simulated CI\n" }, commands: [{ cmd: "npm test -- --repeat 200", exit_code: 0, at: "2026-12-12T09:09:00.000Z" }], task: { goal: "Fix flaky retry timeout", status: "done" } }
    ]
  }
];

export interface DemoCapsule { id: string; name: string; summary: string; agent: string; checkpoints: Checkpoint[]; store: MemoryChunkStore; chunkRefs: number }

const toFiles = (m: Record<string, string>): InputFile[] => Object.keys(m).sort().map((p) => ({ path: p, bytes: utf8Encode(m[p]!) }));

/** Deterministic, clearly simulated sample capsules signed with DEMO_KEY. */
export function buildDemoCapsules(): DemoCapsule[] {
  return SPECS.map((s) => {
    const store = new MemoryChunkStore();
    const state: Record<string, string> = { ...s.base };
    const checkpoints: Checkpoint[] = [];
    let chunkRefs = 0;
    for (const step of s.steps) {
      Object.assign(state, step.set);
      for (const d of step.del ?? []) delete state[d];
      const files = toFiles(state);
      const environment = buildEnvManifest({ runtimes: s.runtimes, platform: "linux-x64", files, envNames: s.envNames, redactedFiles: s.redacted });
      const { checkpoint } = createCheckpoint({ capsule_id: s.id, name: s.name, label: step.label, created_at: step.at, provider: step.provider, files, environment, task: step.task, commands: step.commands, resume: { setup: s.setup, entrypoint: s.entrypoint, notes: ["SIMULATED sample capsule: fictional project, no real sandbox was used."] } }, checkpoints[checkpoints.length - 1] ?? null, store, DEMO_KEY.privateKey);
      chunkRefs += checkpoint.files.reduce((n, f) => n + f.chunks.length, 0);
      checkpoints.push(checkpoint);
    }
    return { id: s.id, name: s.name, summary: s.summary, agent: s.agent, checkpoints, store, chunkRefs };
  });
}
