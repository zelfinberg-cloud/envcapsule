import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assertSafePath, buildDemoCapsules, buildEnvManifest, canonicalize, checkpointHash, createCheckpoint, DEMO_KEY, diffCheckpoints, exportBundle, generateKeyPair, importBundle, keyId, lineDiff, matchesAny, MemoryChunkStore, planResume, readTar, tamperBundle, utf8Encode, verifyBundle, verifyChain, writeTar, CHUNK_SIZE } from "../src/index.js";
import { checkpointWorkspace, exportWorkspace, initWorkspace, loadCheckpoints, logCommand, restoreBundle, scanWorkspace, verifyWorkspace } from "../src/node.js";

const f = (path: string, text: string) => ({ path, bytes: utf8Encode(text) });
const env = buildEnvManifest({ runtimes: { node: "24.0.0" }, platform: "linux-x64" });
const base = { capsule_id: "c1", name: "t", provider: "test", environment: env };

describe("checkpoints", () => {
  it("are deterministic, signed and chained", () => {
    const k = DEMO_KEY.privateKey;
    const s1 = new MemoryChunkStore(), s2 = new MemoryChunkStore();
    const a = createCheckpoint({ ...base, label: "one", created_at: "2026-01-01T00:00:00Z", files: [f("b.txt", "B"), f("a.txt", "A")] }, null, s1, k);
    const b = createCheckpoint({ ...base, label: "one", created_at: "2026-01-01T00:00:00Z", files: [f("a.txt", "A"), f("b.txt", "B")] }, null, s2, k);
    expect(canonicalize(a.checkpoint)).toBe(canonicalize(b.checkpoint));
    expect(a.checkpoint.files.map((x) => x.path)).toEqual(["a.txt", "b.txt"]);
    const c = createCheckpoint({ ...base, label: "two", created_at: "2026-01-01T00:01:00Z", files: [f("a.txt", "A2"), f("b.txt", "B")], commands: [{ cmd: "make", exit_code: 0, at: "2026-01-01T00:00:30Z" }] }, a.checkpoint, s1, k);
    expect(c.checkpoint.parent).toBe(checkpointHash(a.checkpoint));
    expect(c.checkpoint.seq).toBe(2);
    expect(c.stats).toMatchObject({ chunks_new: 1, chunks_reused: 1 });
    expect(c.checkpoint.commands).toEqual([{ seq: 1, cmd: "make", exit_code: 0, at: "2026-01-01T00:00:30Z" }]);
    expect(verifyChain([a.checkpoint, c.checkpoint], s1).valid).toBe(true);
    expect(c.checkpoint.signer.key_id).toBe(keyId(DEMO_KEY.publicKey));
  });
  it("dedupes large files into fixed chunks", () => {
    const s = new MemoryChunkStore();
    const big = new Uint8Array(CHUNK_SIZE * 2 + 10).fill(7);
    const r = createCheckpoint({ ...base, label: "big", created_at: "2026-01-01T00:00:00Z", files: [{ path: "x.bin", bytes: big }, { path: "y.bin", bytes: big }] }, null, s, DEMO_KEY.privateKey);
    expect(r.checkpoint.files[0]!.chunks).toHaveLength(3);
    expect(s.list()).toHaveLength(2);
  });
  it("detects tampered signatures, broken chains, modified chunks and untrusted keys", () => {
    const s = new MemoryChunkStore();
    const a = createCheckpoint({ ...base, label: "a", created_at: "2026-01-01T00:00:00Z", files: [f("a.txt", "A")] }, null, s, DEMO_KEY.privateKey).checkpoint;
    const b = createCheckpoint({ ...base, label: "b", created_at: "2026-01-01T00:00:01Z", files: [f("a.txt", "AB")] }, a, s, DEMO_KEY.privateKey).checkpoint;
    expect(verifyChain([{ ...b, label: "evil" }], s).errors.map((e) => e.code)).toEqual(expect.arrayContaining(["BAD_SIGNATURE", "BROKEN_CHAIN"]));
    expect(verifyChain([a, b], s, { trustedKeyIds: ["ed25519:0000000000000000"] }).errors[0]!.code).toBe("UNTRUSTED_KEY");
    const h = a.files[0]!.chunks[0]!;
    const bad = new MemoryChunkStore();
    for (const x of s.list()) bad.put(x, x === h ? utf8Encode("Z") : s.get(x)!);
    const r = verifyChain([a, b], bad);
    expect(r.valid).toBe(false);
    expect(r.errors[0]).toMatchObject({ code: "CHUNK_HASH_MISMATCH", path: "a.txt", seq: 1 });
  });
  it("rejects unsafe paths", () => {
    for (const p of ["../x", "/etc/passwd", "a//b", "a/./b", ".envcapsule/key.json", "C:/x", "a\\b"]) expect(() => assertSafePath(p)).toThrow();
    expect(assertSafePath("src/a.ts")).toBe("src/a.ts");
  });
  it("records env var names only and flags secrets", () => {
    const e = buildEnvManifest({ envNames: ["PATH", "OPENAI_API_KEY", "GITHUB_TOKEN", "bad-name", "DB_PASSWORD"], files: [f("pnpm-lock.yaml", "x")], redactedFiles: [".env"] });
    expect(e.env_var_names).toEqual(["DB_PASSWORD", "GITHUB_TOKEN", "OPENAI_API_KEY", "PATH"]);
    expect(e.secret_names).toEqual(["DB_PASSWORD", "GITHUB_TOKEN", "OPENAI_API_KEY"]);
    expect(e.lockfiles[0]!.path).toBe("pnpm-lock.yaml");
    expect(JSON.stringify(e)).not.toContain("sk-");
  });
});

describe("diff, tar and bundles", () => {
  it("line diff", () => {
    expect(lineDiff("a\nb\nc\n", "a\nc\nd\n")).toEqual([{ op: "eq", text: "a" }, { op: "del", text: "b" }, { op: "eq", text: "c" }, { op: "add", text: "d" }]);
  });
  it("diffs demo checkpoints", () => {
    const [atlas] = buildDemoCapsules();
    const d = diffCheckpoints(atlas!.checkpoints[1]!, atlas!.checkpoints[2]!, atlas!.store);
    expect(d.summary).toMatchObject({ added: 1, modified: 2, removed: 0 });
    expect(d.changes.find((c) => c.path === "CHANGELOG.md")!.status).toBe("added");
  });
  it("tar round-trips and rejects corrupted headers", () => {
    const t = writeTar([{ name: "a", data: utf8Encode("hello") }, { name: "b", data: new Uint8Array(0) }]);
    expect(readTar(t).map((e) => e.name)).toEqual(["a", "b"]);
    const c = t.slice(); c[0] = 0x7a;
    expect(() => readTar(c)).toThrow(/checksum/);
  });
  it("demo bundles are byte-identical across builds and verify; tampering is caught", () => {
    const a = buildDemoCapsules(), b = buildDemoCapsules();
    for (let i = 0; i < a.length; i++) {
      const x = exportBundle(a[i]!.checkpoints, a[i]!.store).bytes, y = exportBundle(b[i]!.checkpoints, b[i]!.store).bytes;
      expect(Buffer.from(x).equals(Buffer.from(y))).toBe(true);
      expect(verifyBundle(x).valid).toBe(true);
      const t = verifyBundle(tamperBundle(x));
      expect(t.valid).toBe(false);
      expect(t.errors[0]!.code).toBe("CHUNK_HASH_MISMATCH");
    }
    expect(verifyBundle(utf8Encode("not a tar")).errors[0]!.code).toBe("BAD_TAR");
  });
  it("resume plan flags secrets and version drift without running anything", () => {
    const [atlas] = buildDemoCapsules();
    const r = planResume(atlas!.checkpoints[2]!, { runtimes: { node: "22.1.0" }, envNames: [] });
    expect(r.checks.some((c) => c.level === "warn" && c.message.includes("node major"))).toBe(true);
    expect(r.checks.some((c) => c.message.includes("Provide LEDGER_API_TOKEN"))).toBe(true);
    expect(r.notes.join(" ")).toContain("not captured");
    expect(r.setup).toEqual(["pnpm install --frozen-lockfile"]);
  });
});

describe("filesystem workflow", () => {
  it("init → checkpoint → export → restore → checkpoint again on the restored side", () => {
    const root = mkdtempSync(join(tmpdir(), "ecap-"));
    mkdirSync(join(root, "src")); mkdirSync(join(root, "node_modules/x"), { recursive: true });
    writeFileSync(join(root, "src/a.js"), "one\n");
    writeFileSync(join(root, "run.sh"), "#!/bin/sh\necho hi\n", { mode: 0o755 });
    writeFileSync(join(root, ".env"), "SECRET=sk-live-123\n");
    writeFileSync(join(root, "node_modules/x/i.js"), "x");
    initWorkspace(root, { name: "demo", capsuleId: "cap-1", setup: ["npm ci"], entrypoint: "npm test" });
    expect(scanWorkspace(root).redacted).toEqual([".env"]);
    logCommand(root, "npm test", 1, "2026-01-01T00:00:00Z");
    const one = checkpointWorkspace(root, { label: "first", at: "2026-01-01T00:00:01Z" });
    expect(one.checkpoint.files.map((x) => x.path)).toEqual(["run.sh", "src/a.js"]);
    expect(one.checkpoint.commands).toHaveLength(1);
    writeFileSync(join(root, "src/a.js"), "two\n");
    checkpointWorkspace(root, { label: "second", at: "2026-01-01T00:00:02Z" });
    expect(verifyWorkspace(root).valid).toBe(true);
    const out = join(root, "..", "ecap-" + Date.now() + ".capsule");
    exportWorkspace(root, out);
    const bytes = new Uint8Array(readFileSync(out));
    expect(new TextDecoder().decode(bytes)).not.toContain("sk-live-123");
    const dest = mkdtempSync(join(tmpdir(), "ecap-r-"));
    const r = restoreBundle(bytes, dest, { verify: (b) => verifyBundle(b) });
    expect(r.files).toBe(2);
    expect(readFileSync(join(dest, "src/a.js"), "utf8")).toBe("two\n");
    expect(statSync(join(dest, "run.sh")).mode & 0o111).not.toBe(0);
    expect(existsSync(join(dest, ".env"))).toBe(false);
    writeFileSync(join(dest, "src/a.js"), "three\n");
    const third = checkpointWorkspace(dest, { label: "third", at: "2026-01-01T00:00:03Z", provider: "elsewhere" });
    expect(third.checkpoint.seq).toBe(3);
    expect(verifyWorkspace(dest).valid).toBe(true);
    expect(loadCheckpoints(dest).map((c) => c.signer.key_id)[2]).not.toBe(loadCheckpoints(dest)[0]!.signer.key_id);
    expect(() => restoreBundle(bytes, dest, { verify: (b) => verifyBundle(b) })).toThrow(/empty/);
    expect(() => restoreBundle(tamperBundle(bytes), join(dest, "..", "nope-" + Date.now()), { verify: (b) => verifyBundle(b) })).toThrow(/verification/);
  });
  it("ignore matcher", () => {
    expect(matchesAny("a/node_modules/b.js", ["node_modules/"])).toBe(true);
    expect(matchesAny("config/.env.production", [".env.*"])).toBe(true);
    expect(matchesAny("src/env.ts", [".env"])).toBe(false);
    expect(generateKeyPair().publicKey).toHaveLength(43);
    expect(importBundle(exportBundle(buildDemoCapsules()[1]!.checkpoints, buildDemoCapsules()[1]!.store).bytes).checkpoints).toHaveLength(2);
  });
});
