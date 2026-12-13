import Link from "next/link";

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="15" fill="#1C2431" />
      <rect x="14" y="20" width="36" height="24" rx="12" fill="none" stroke="#F8FAFC" strokeWidth="4" />
      <path d="M32 20v24" stroke="#F8FAFC" strokeWidth="4" />
      <rect x="14" y="20" width="18" height="24" rx="12" fill="#5EEAD4" />
      <path d="M14 32h18" stroke="#1C2431" strokeWidth="3" />
    </svg>
  );
}

export function Logo({ dark = true, size = 28 }: { dark?: boolean; size?: number }) {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="EnvCapsule home">
      <LogoMark size={size} />
      <span className={"text-[15.5px] font-semibold tracking-tight " + (dark ? "text-white" : "text-ink")}>Env<span className="text-branch">Capsule</span></span>
    </Link>
  );
}

export function Card({ title, action, children, className = "", padded = true, testId }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; padded?: boolean; testId?: string }) {
  return (
    <section data-testid={testId} className={"min-w-0 rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)] " + className}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 className="text-[14.5px] font-semibold text-ink">{title}</h2>
          {action}
        </div>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function PageHeader({ eyebrow, title, children, sub }: { eyebrow: string; title: React.ReactNode; children?: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line bg-surface px-5 py-6 md:px-10">
      <div className="min-w-0">
        <p className="mono text-[11px] uppercase tracking-[0.16em] text-muted">{eyebrow}</p>
        <h1 className="mt-1.5 break-words text-[24px] font-bold tracking-tight text-ink md:text-[27px]">{title}</h1>
        {sub && <div className="mt-1 text-[13.5px] text-sub">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

export function SimBanner({ children }: { children?: React.ReactNode }) {
  return (
    <div role="note" data-testid="sim-banner" className="flex items-start gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mt-0.5 shrink-0" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
      <p><strong className="font-semibold">Simulated sample data.</strong> {children ?? <>Atlas Ledger, Nimbus and Harbor are fictional projects. No real sandbox, provider or agent was used; checkpoints are signed with the public demo key.</>}</p>
    </div>
  );
}

export function Kpi({ label, value, hint, testId }: { label: string; value: React.ReactNode; hint?: React.ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="rounded-2xl border border-line bg-surface px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <p className="text-[12.5px] font-medium text-muted">{label}</p>
      <p className="tabular mt-1 text-[26px] font-bold tracking-tight text-ink">{value}</p>
      {hint && <p className="mt-0.5 text-[12.5px] text-muted">{hint}</p>}
    </div>
  );
}

export function Button({ href, children, variant = "primary", testId }: { href: string; children: React.ReactNode; variant?: "primary" | "ghost" | "light"; testId?: string }) {
  const cls = variant === "primary" ? "bg-branch text-midnight hover:bg-teal-200" : variant === "light" ? "border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]" : "border border-line bg-surface text-ink hover:bg-paper";
  return <Link href={href} data-testid={testId} className={"inline-flex items-center gap-2 rounded-[10px] px-4 py-2 text-[14px] font-semibold transition " + cls}>{children}</Link>;
}

export function ProviderChip({ name }: { name: string }) {
  return <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11.5px] font-medium text-slate-700 ring-1 ring-slate-200">{name}</span>;
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export function fmtBytes(n: number): string {
  return n < 1024 ? n + " B" : n < 1024 * 1024 ? (n / 1024).toFixed(1) + " KB" : (n / 1024 / 1024).toFixed(1) + " MB";
}
