import { createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { tamperBundle } from "@envcapsule/core";
import { resetRepository } from "@/server/context";
import { resetRateLimits } from "@/server/security/http";
import * as health from "@/app/api/health/route";
import * as capsules from "@/app/api/capsules/route";
import * as exp from "@/app/api/capsules/[id]/export/route";
import * as verify from "@/app/api/verify/route";
import * as checkout from "@/app/api/billing/checkout/route";
import * as paddle from "@/app/api/webhooks/paddle/route";

const H = { "content-type": "application/json", origin: "http://localhost:3600", host: "localhost:3600", "sec-fetch-site": "same-origin" };
const req = (method: string, body?: unknown, headers: Record<string, string> = H) => new Request("http://localhost:3600/api", { method, headers, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) });
const bin = (b: Uint8Array, type = "application/octet-stream") => new Request("http://localhost:3600/api/verify", { method: "POST", headers: { "content-type": type }, body: b as BodyInit });

beforeAll(() => {
  process.env.DATABASE_URL = "file:" + join(mkdtempSync(join(tmpdir(), "ecap-web-")), "t.db");
  process.env.ENVCAPSULE_MIGRATIONS_DIR = join(process.cwd(), "migrations", "sqlite");
  delete process.env.PADDLE_API_KEY;
  delete process.env.PADDLE_WEBHOOK_SECRET;
  resetRepository();
});
beforeEach(() => resetRateLimits());

describe("api", () => {
  it("health and capsule list", async () => {
    expect(await (await health.GET()).json()).toMatchObject({ status: "ok", capsules: 3 });
    const j = await (await capsules.GET()).json();
    expect(j.simulated).toBe(true);
    expect(j.capsules.map((c: { checkpoints: number }) => c.checkpoints)).toEqual([3, 2, 3]);
  });
  it("export is deterministic and verifies; tampering and bad input are rejected", async () => {
    const get = async () => new Uint8Array(await (await exp.GET(new Request("http://x"), { params: Promise.resolve({ id: "atlas-csv-quoting" }) })).arrayBuffer());
    const a = await get(), b = await get();
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    expect((await (await verify.POST(bin(a))).json()).valid).toBe(true);
    const bad = await (await verify.POST(bin(tamperBundle(a)))).json();
    expect(bad.valid).toBe(false);
    expect(bad.errors[0].code).toBe("CHUNK_HASH_MISMATCH");
    expect((await verify.POST(bin(a, "text/plain"))).status).toBe(415);
    expect((await exp.GET(new Request("http://x"), { params: Promise.resolve({ id: "nope" }) })).status).toBe(404);
  });
  it("billing checkout returns 503 until Paddle is configured; webhook 503 without secret", async () => {
    const r = await checkout.POST(req("POST", { plan: "team" }));
    expect(r.status).toBe(503);
    expect((await r.json()).error.code).toBe("BILLING_NOT_CONFIGURED");
    expect((await checkout.POST(req("POST", { plan: "gold" }))).status).toBe(422);
    expect((await checkout.POST(req("POST", { plan: "team" }, { ...H, origin: "https://evil.example", "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect((await paddle.POST(req("POST", "{}"))).status).toBe(503);
  });
  it("paddle webhook verifies HMAC, is idempotent and ignores stale events", async () => {
    process.env.PADDLE_WEBHOOK_SECRET = "whsec_test";
    process.env.PADDLE_PRICE_TEAM = "pri_team";
    try {
      const send = (ev: unknown, sig?: string) => {
        const raw = JSON.stringify(ev), ts = Math.floor(Date.now() / 1000);
        const h1 = createHmac("sha256", "whsec_test").update(ts + ":" + raw).digest("hex");
        return paddle.POST(new Request("http://localhost/api/webhooks/paddle", { method: "POST", headers: { "paddle-signature": sig ?? "ts=" + ts + ";h1=" + h1 }, body: raw }));
      };
      const ev = { event_id: "evt_1", event_type: "subscription.created", occurred_at: "2026-12-13T10:00:00Z", data: { id: "sub_1", status: "active", customer_id: "ctm_1", items: [{ price: { id: "pri_team" } }] } };
      expect((await send(ev, "ts=1;h1=00")).status).toBe(401);
      expect(await (await send(ev)).json()).toMatchObject({ duplicate: false, status: "processed" });
      expect(await (await send(ev)).json()).toMatchObject({ duplicate: true });
      expect(await (await send({ ...ev, event_id: "evt_0", occurred_at: "2026-12-12T10:00:00Z" })).json()).toMatchObject({ status: "stale" });
    } finally { delete process.env.PADDLE_WEBHOOK_SECRET; delete process.env.PADDLE_PRICE_TEAM; }
  });
});
