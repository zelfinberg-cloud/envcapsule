import { AppShell } from "@/components/app-shell";
import { CheckoutButton } from "@/components/checkout-button";
import { Card, PageHeader } from "@/components/ui";
import { billingConfigured } from "@/server/services/billing";
import { demoKeyId, demoPublicKey } from "@/server/services/demo";
import { PLANS } from "@/server/services/plans";

export const metadata = { title: "Settings & billing" };
export const dynamic = "force-dynamic";

export default function SettingsPage() {
  const configured = billingConfigured();
  return (
    <AppShell active="/settings">
      <PageHeader eyebrow="Settings" title="Settings & billing" sub={configured ? "Paddle billing is configured." : "Billing is not configured on this server (checkout returns 503)."} />
      <div className="space-y-5 px-5 py-6 md:px-10">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((p) => (
            <section key={p.id} data-testid={"plan-" + p.id} className={"flex flex-col rounded-2xl border bg-surface p-5 " + (p.id === "team" ? "border-teal-300 ring-1 ring-teal-200" : "border-line")}>
              <p className="text-[14px] font-semibold">{p.name}{p.id === "team" && <span className="ml-2 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] text-teal-800">Popular</span>}</p>
              <p className="mt-1 text-[30px] font-bold tracking-tight">&#36;{p.price}<span className="text-[13px] font-normal text-muted">/mo</span></p>
              <p className="mt-1 text-[13px] text-sub">{p.blurb}</p>
              <ul className="mt-3 flex-1 space-y-1.5 text-[13px] text-sub">{p.features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
              <div className="mt-4">{p.id === "community" ? <p className="rounded-[10px] border border-line px-4 py-2 text-center text-[14px] text-muted">Self-hosted · free</p> : <CheckoutButton plan={p.id} label={"Choose " + p.name} />}</div>
            </section>
          ))}
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Signing keys">
            <dl className="grid gap-y-2 text-[13px] sm:grid-cols-[130px_1fr]">
              <dt className="text-muted">Demo key id</dt><dd className="mono break-all">{demoKeyId}</dd>
              <dt className="text-muted">Public key</dt><dd className="mono break-all text-[12px]">{demoPublicKey}</dd>
              <dt className="text-muted">Published at</dt><dd><a className="text-link hover:underline" href="/.well-known/envcapsule-keys.json">/.well-known/envcapsule-keys.json</a></dd>
            </dl>
            <p className="mt-3 text-[12.5px] text-muted">Sample capsules use a public demo key. In your sandboxes, each workspace gets its own key in .envcapsule/key.json, or set ENVCAPSULE_SIGNING_KEY. Pin trusted signers with <span className="mono">envcapsule verify --trust</span>.</p>
          </Card>
          <Card title="Environment">
            <ul className="mono space-y-1.5 text-[12px] text-sub">
              <li>DATABASE_URL=file:./.data/envcapsule.db <span className="font-sans text-muted">(billing state only)</span></li>
              <li>PADDLE_API_KEY / PADDLE_WEBHOOK_SECRET</li>
              <li>PADDLE_PRICE_PRO | PADDLE_PRICE_TEAM | PADDLE_PRICE_SCALE</li>
              <li>PADDLE_ENVIRONMENT=sandbox|production</li>
            </ul>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
