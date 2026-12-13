import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { main, parseArgs } from "../src/index.js";

async function run(argv: string[], cwd: string, env: NodeJS.ProcessEnv = { PATH: "/usr/bin", OPENAI_API_KEY: "sk-test-should-never-appear" }) {
  let out = "", err = "";
  const code = await main(argv, { out: (s) => { out += s; }, err: (s) => { err += s; }, cwd, color: false, env, now: () => "2026-12-14T00:00:00.000Z" });
  return { code, out, err };
}

describe("cli", () => {
  it("parses flags", () => {
    expect(parseArgs(["checkpoint", "--label", "x", "--json"])).toEqual({ _: ["checkpoint"], flags: { label: "x", json: true } });
    expect(parseArgs(["checkpoint", "-m", "a b"]).flags.m).toBe("a b");
    expect(parseArgs(["log", "--exit", "0", "--", "npm", "test"])).toEqual({ _: ["log", "npm", "test"], flags: { exit: "0" } });
  });
  it("full flow: init, log, checkpoint, diff, export, verify, restore, resume", async () => {
    const d = mkdtempSync(join(tmpdir(), "ecap-cli-"));
    mkdirSync(join(d, "src"));
    writeFileSync(join(d, "src/app.js"), "console.log(1)\n");
    writeFileSync(join(d, ".env"), "OPENAI_API_KEY=sk-test-should-never-appear\n");
    expect((await run(["init", "--name", "demo", "--setup", "npm ci", "--entrypoint", "npm test"], d)).code).toBe(0);
    expect((await run(["init"], d)).code).toBe(2);
    expect((await run(["log", "--exit", "0", "--", "npm", "ci"], d)).out).toContain("Logged: npm ci");
    const c1 = await run(["checkpoint", "--label", "first"], d);
    expect(c1.out).toContain("Checkpoint #1");
    expect(c1.out).toContain("redacted (never stored): .env");
    writeFileSync(join(d, "src/app.js"), "console.log(2)\n");
    writeFileSync(join(d, "src/new.js"), "export {}\n");
    expect((await run(["checkpoint", "-m", "second"], d)).code).toBe(0);
    const diff = await run(["diff", "--lines"], d);
    expect(diff.out).toContain("1 added, 1 modified, 0 removed");
    expect(diff.out).toContain("+ console.log(2)");
    const ex = await run(["export", "out.capsule"], d);
    expect(ex.out).toContain("2 checkpoint(s)");
    expect(readFileSync(join(d, "out.capsule")).toString("latin1")).not.toContain("sk-test-should-never-appear");
    const v = await run(["verify", "out.capsule"], d);
    expect(v.code).toBe(0);
    expect(v.out).toContain("VALID");
    const r = await run(["restore", "out.capsule", "../" + d.split("/").pop() + "-restored"], d);
    expect(r.code).toBe(0);
    const dest = d + "-restored";
    expect(readFileSync(join(dest, "src/app.js"), "utf8")).toBe("console.log(2)\n");
    const res = await run(["resume"], dest, { PATH: "/usr/bin" });
    expect(res.out).toContain("Provide OPENAI_API_KEY");
    expect(res.out).toContain("1. npm ci");
    expect(res.out).toContain("Recreate .env");
    expect((await run(["resume", "--run"], dest)).code).toBe(2);
    const j = JSON.parse((await run(["verify", "--json"], dest)).out);
    expect(j.checkpoints).toHaveLength(2);
  });
  it("verify fails on a tampered capsule and on untrusted keys", async () => {
    const d = mkdtempSync(join(tmpdir(), "ecap-cli-"));
    writeFileSync(join(d, "a.txt"), "hello world\n");
    await run(["init"], d);
    await run(["checkpoint", "-m", "x"], d);
    await run(["export", "x.capsule"], d);
    const buf = readFileSync(join(d, "x.capsule"));
    const i = buf.indexOf("hello world");
    buf[i] = 0x48;
    writeFileSync(join(d, "bad.capsule"), buf);
    const v = await run(["verify", "bad.capsule"], d);
    expect(v.code).toBe(1);
    expect(v.out).toContain("CHUNK_HASH_MISMATCH");
    expect((await run(["restore", "bad.capsule", "r"], d)).code).toBe(1);
    expect((await run(["verify", "x.capsule", "--trust", "ed25519:0000000000000000"], d)).out).toContain("UNTRUSTED_KEY");
    expect((await run(["nope"], d)).code).toBe(2);
  });
});
