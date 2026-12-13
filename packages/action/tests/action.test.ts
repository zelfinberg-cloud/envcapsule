import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { verifyBundle } from "@envcapsule/core";
import { readInputs, run, writeOutputs } from "../src/run.js";

describe("action", () => {
  it("reads inputs with defaults", () => {
    const i = readInputs({ GITHUB_WORKSPACE: "/w", RUNNER_TEMP: "/t", GITHUB_WORKFLOW: "CI", GITHUB_RUN_NUMBER: "7", INPUT_NAME: "agent" });
    expect(i).toMatchObject({ path: ".", name: "agent", label: "CI CI #7", output: "/t/agent.capsule" });
  });
  it("checkpoints, exports a verified capsule and writes outputs", () => {
    const ws = mkdtempSync(join(tmpdir(), "ecap-act-"));
    writeFileSync(join(ws, "a.txt"), "hi\n");
    const out = join(ws, "..", "act-" + Date.now() + ".capsule");
    const r = run({ path: ".", name: "t", label: "ci", output: out, workspace: ws, provider: "github-actions" }, { PATH: "x" }, "2026-12-14T00:00:00.000Z");
    expect(r.seq).toBe(1);
    expect(r.ephemeralKey).toBe(true);
    expect(verifyBundle(new Uint8Array(readFileSync(out))).valid).toBe(true);
    const o = join(ws, "..", "out-" + Date.now());
    writeOutputs(r, { GITHUB_OUTPUT: o });
    expect(readFileSync(o, "utf8")).toContain("checkpoint-hash=" + r.hash);
    expect(run({ path: ".", name: "t", label: "ci2", output: out, workspace: ws, provider: "github-actions" }, { PATH: "x" }, "2026-12-14T00:01:00.000Z").seq).toBe(2);
  });
});
