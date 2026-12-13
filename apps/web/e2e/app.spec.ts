import { expect, shot, test } from "./fixtures";

test("landing explains the product and its limits", async ({ page, guard }) => {
  void guard;
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("sandbox will die");
  await expect(page.getByText("No live process migration.")).toBeVisible();
  await shot(page, "landing");
  await page.getByTestId("cta-demo").click();
  await expect(page).toHaveURL(/\/capsules$/);
});

test("dashboard and capsule detail: timeline, handoff and diff viewer", async ({ page, guard }) => {
  void guard;
  await page.goto("/capsules");
  await expect(page.getByTestId("sim-banner")).toBeVisible();
  await expect(page.getByTestId("capsule-row")).toHaveCount(3);
  await expect(page.getByTestId("kpi-checkpoints")).toContainText("8");
  await expect(page.getByTestId("kpi-handoffs")).toContainText("2");
  await shot(page, "capsules");
  await page.getByRole("link", { name: "atlas-csv-quoting" }).click();
  await expect(page).toHaveURL(/capsules\/atlas-csv-quoting$/);
  await expect(page.getByTestId("timeline-item")).toHaveCount(3);
  await expect(page.getByTestId("handoff")).toContainText("local-docker");
  await expect(page.getByTestId("diff-summary")).toContainText("1 added · 2 modified · 0 removed");
  await page.getByTestId("diff-file").filter({ hasText: "test/csv.test.js" }).click();
  await expect(page.getByTestId("diff-lines")).toContainText("escaped quotes");
  await expect(page.getByTestId("env-manifest")).toContainText("LEDGER_API_TOKEN");
  await expect(page.getByTestId("resume-plan")).toContainText("pnpm install --frozen-lockfile");
  await shot(page, "capsule");
  await page.getByTestId("timeline-item").first().click();
  await expect(page.getByTestId("diff-viewer")).toContainText("initial snapshot");
  await expect(page.getByTestId("command-log")).toContainText("✗ 1");
});

test("verify page: valid sample, then a flipped byte is caught", async ({ page, guard }) => {
  void guard;
  await page.goto("/verify");
  await page.getByTestId("load-harbor-flaky-test").click();
  await expect(page.getByTestId("source")).toContainText("harbor-flaky-test.capsule");
  await page.getByTestId("verify").click();
  await expect(page.getByTestId("verify-result")).toHaveAttribute("data-overall", "VALID");
  await expect(page.getByTestId("verify-result")).toContainText("3 checkpoint(s)");
  await page.getByTestId("tamper").click();
  await page.getByTestId("verify").click();
  await expect(page.getByTestId("verify-result")).toHaveAttribute("data-overall", "INVALID");
  await expect(page.getByTestId("verify-result")).toContainText("CHUNK_HASH_MISMATCH");
  await shot(page, "verify");
});

test("settings: four plans and the 503 checkout stub", async ({ page, guard }) => {
  guard.allow(/\/api\/billing\/checkout/);
  guard.allow(/503/);
  await page.goto("/settings");
  for (const id of ["community", "pro", "team", "scale"]) await expect(page.getByTestId("plan-" + id)).toBeVisible();
  await expect(page.getByTestId("plan-scale")).toContainText("$399");
  await page.getByTestId("checkout-team").click();
  await expect(page.getByTestId("checkout-msg-team")).toContainText("Billing is not configured");
  await shot(page, "settings");
});

test("mobile layout and security headers", async ({ page, guard, request }) => {
  void guard;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/capsules/harbor-flaky-test");
  await expect(page.getByTestId("timeline-item")).toHaveCount(3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "../../artifacts/mobile.png" });
  const res = await request.get("/capsules");
  expect(res.headers()["content-security-policy"]).toContain("nonce-");
  expect(res.headers()["x-frame-options"]).toBe("DENY");
  const keys = await (await request.get("/.well-known/envcapsule-keys.json")).json();
  expect(keys.keys[0].alg).toBe("Ed25519");
  expect((await request.get("/capsules/nope")).status()).toBe(404);
});
