import Link from "next/link";
import { Button, Logo } from "@/components/ui";
import { PLANS } from "@/server/services/plans";

const STEPS = [
  { n: "01", t: "Create", d: "envcapsule init in any sandbox. A capsule id, an Ed25519 key (gitignored) and the setup + entrypoint that rebuild the work." },
  { n: "02", t: "Checkpoint", d: "Files become 64 KB content-addressed chunks, deduplicated across checkpoints. The manifest records runtimes, lockfile hashes and env var names, never values." },
  { n: "03", t: "Export & verify", d: "One deterministic .capsule file. Anyone can verify every hash, signature and parent link offline, before trusting a single byte." },
  { n: "04", t: "Restore & resume", d: "Restore into an empty directory on E2B, Modal, Daytona, Docker or CI. resume checks the environment, lists the secrets to supply and prints the plan." }
];

const FEATURES = [
  { t: "Survives sandbox death", d: "Sandboxes time out, get preempted and hit quotas. A checkpoint every few steps means the next sandbox starts from files and a plan, not from zero." },
  { t: "Provider handoff", d: "Start on a hosted sandbox, finish on a laptop container or a CI runner. Each provider signs its own checkpoints in one chain." },
  { t: "Secrets never travel", d: ".env, keys and credential files are skipped and listed as redacted. Environment variables are recorded by name; resume tells you what to provide." },
  { t: "Reviewable history", d: "Every checkpoint carries the agent's task state and an ordered command log. diff shows exactly which lines changed between any two." },
  { t: "CI-native", d: "The GitHub Action checkpoints the workspace after a job and uploads the .capsule as an artifact, so a failed run can be resumed locally." },
  { t: "Deterministic & offline", d: "Same files and inputs, same bytes. RFC 8785 canonical JSON, SHA-256, Ed25519. No network calls, no accounts." }
];

const CLI = [
  "$ envcapsule init --setup \"pnpm i\" --entrypoint \"pnpm test\"",
  "$ envcapsule checkpoint -m \"parser rewritten\"",
  "Checkpoint #2 8c1f0e93a4d2 \"parser rewritten\"",
  "  5 file(s), 1 new chunk(s), 4 reused · redacted: .env",
  "$ envcapsule export atlas.capsule",
  "",
  "# sandbox died. on another machine:",
  "$ envcapsule restore atlas.capsule ./atlas",
  "Verified and restored checkpoint #2 (5 files)",
  "$ cd atlas && envcapsule resume",
  "  ✓ node 24.11.0 matches capsule 24.11.0",
  "  → Provide LEDGER_API_TOKEN (secret values are never stored)",
  "  1. pnpm install --frozen-lockfile",
  "  ▶ pnpm test -- csv"
].join("\n");

export default function Landing() {
  return (
    <div className="bg-paper">
      <div className="relative overflow-hidden bg-midnight text-white">
        <div className="ea-glow pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="ea-grid pointer-events-none absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent)]" aria-hidden="true" />
        <header className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Logo />
          <nav aria-label="Site" className="flex items-center gap-1 text-[14px] sm:gap-4">
            <Link href="/capsules" className="hidden px-2 py-1 text-white/70 hover:text-white sm:inline">Capsules</Link>
            <Link href="/verify" className="hidden px-2 py-1 text-white/70 hover:text-white sm:inline">Verify</Link>
            <Link href="/settings" className="hidden px-2 py-1 text-white/70 hover:text-white sm:inline">Pricing</Link>
            <a href="https://github.com/zelfinberg-cloud/envcapsule" className="rounded-lg border border-white/15 px-3 py-1.5 text-white/90 hover:bg-white/10">GitHub</a>
          </nav>
        </header>
        <section className="relative mx-auto grid max-w-6xl items-center gap-10 px-6 pb-20 pt-10 lg:grid-cols-[1.05fr_1fr] lg:pt-14">
          <div>
            <p className="mono inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11.5px] uppercase tracking-[0.14em] text-branch">Open protocol · Apache-2.0</p>
            <h1 className="mt-5 text-[40px] font-bold leading-[1.05] tracking-tight sm:text-[52px]">Your agent&rsquo;s sandbox will die. Its work doesn&rsquo;t have to.</h1>
            <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-white/70">EnvCapsule checkpoints an AI agent&rsquo;s workspace into a portable, content-addressed, signed capsule: files, environment manifest, task state, command log and a resume plan. Verify it offline. Restore it on any provider.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button href="/capsules" testId="cta-demo">Explore sample capsules →</Button>
              <Button href="/verify" variant="light">Verify a capsule</Button>
            </div>
            <p className="mono mt-6 text-[12.5px] text-white/45">npx envcapsule init &nbsp;·&nbsp; works offline &nbsp;·&nbsp; Node 22+</p>
          </div>
          <pre className="mono overflow-x-auto rounded-2xl border border-white/10 bg-panel/90 p-5 text-[12.5px] leading-[1.7] text-white/80 shadow-2xl">{CLI}</pre>
        </section>
      </div>

      <section className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="text-[28px] font-bold tracking-tight">Create → Checkpoint → Export → Restore → Resume</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <div key={s.n} className="rounded-2xl border border-line bg-surface p-5">
              <p className="mono text-[12px] text-branch-deep">{s.n}</p>
              <h3 className="mt-2 text-[16px] font-semibold">{s.t}</h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-sub">{s.d}</p>
            </div>
          ))}
        </div>
        <div className="mt-12 grid gap-x-8 gap-y-6 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.t}><h3 className="text-[15px] font-semibold">{f.t}</h3><p className="mt-1.5 text-[13.5px] leading-relaxed text-sub">{f.d}</p></div>
          ))}
        </div>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-6xl px-6 py-14">
          <h2 className="text-[22px] font-bold tracking-tight">Honest limits</h2>
          <ul className="mt-5 grid gap-4 text-[14px] leading-relaxed text-sub md:grid-cols-3">
            <li><strong className="text-ink">No live process migration.</strong> Processes, RAM, sockets and kernel state are not captured. Different kernels and CPU architectures make that impractical. A capsule restores files plus a resume plan.</li>
            <li><strong className="text-ink">Dependencies are rebuilt, not shipped.</strong> node_modules, virtualenvs and caches are skipped; lockfile hashes plus the setup commands rebuild them.</li>
            <li><strong className="text-ink">Signatures prove integrity, not identity,</strong> until you pin the signer&rsquo;s key id with --trust. Symlinks are skipped and reported.</li>
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="text-[22px] font-bold tracking-tight">Pricing</h2>
        <p className="mt-1 text-[14px] text-sub">The protocol, CLI and Action are free forever. Hosted plans are billed by Paddle (merchant of record).</p>
        <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((p) => (
            <div key={p.id} className="rounded-2xl border border-line bg-surface p-5">
              <p className="text-[14px] font-semibold">{p.name}</p>
              <p className="mt-1 text-[28px] font-bold tracking-tight">&#36;{p.price}<span className="text-[13px] font-normal text-muted">/mo</span></p>
              <p className="mt-1 text-[13px] text-sub">{p.blurb}</p>
            </div>
          ))}
        </div>
      </section>
      <footer className="border-t border-line py-8 text-center text-[12.5px] text-muted">EnvCapsule · Apache-2.0 · Sample data in this app is simulated.</footer>
    </div>
  );
}
