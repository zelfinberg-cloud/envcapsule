import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { Card, Kpi, PageHeader, ProviderChip, SimBanner, fmtBytes, fmtDate } from "@/components/ui";
import { capsuleSummary, demoCapsules } from "@/server/services/demo";

export const metadata = { title: "Capsules" };

export default function CapsulesPage() {
  const rows = demoCapsules().map(capsuleSummary);
  const cps = rows.reduce((n, r) => n + r.checkpoints, 0);
  const refs = rows.reduce((n, r) => n + r.chunkRefs, 0), stored = rows.reduce((n, r) => n + r.chunks, 0);
  const handoffs = rows.filter((r) => r.providers.length > 1).length;
  return (
    <AppShell active="/capsules">
      <PageHeader eyebrow="Workspace capsules" title="Capsules" sub="Every checkpoint is signed, chained to its parent and stored as deduplicated chunks." />
      <div className="space-y-5 px-5 py-6 md:px-10">
        <SimBanner />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label="Capsules" value={rows.length} testId="kpi-capsules" />
          <Kpi label="Checkpoints" value={cps} testId="kpi-checkpoints" />
          <Kpi label="Chunk dedupe" value={Math.round((1 - stored / refs) * 100) + "%"} hint={stored + " stored of " + refs + " referenced"} testId="kpi-dedupe" />
          <Kpi label="Cross-provider handoffs" value={handoffs} testId="kpi-handoffs" />
        </div>
        <Card title="All capsules" padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[13.5px]">
              <thead className="text-[12px] text-muted"><tr className="border-b border-line"><th className="px-5 py-2.5 font-medium">Capsule</th><th className="px-3 py-2.5 font-medium">Providers</th><th className="px-3 py-2.5 font-medium">Checkpoints</th><th className="px-3 py-2.5 font-medium">Files</th><th className="px-3 py-2.5 font-medium">Head</th><th className="px-5 py-2.5 font-medium">Updated</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-testid="capsule-row" className="border-b border-line last:border-0 hover:bg-paper">
                    <td className="px-5 py-3"><Link href={"/capsules/" + r.id} className="mono font-medium text-link hover:underline">{r.name}</Link><p className="mt-0.5 max-w-[340px] text-[12.5px] text-muted">{r.agent}</p></td>
                    <td className="px-3 py-3"><div className="flex flex-wrap gap-1">{r.providers.map((p) => <ProviderChip key={p} name={p} />)}</div></td>
                    <td className="tabular px-3 py-3">{r.checkpoints}</td>
                    <td className="tabular px-3 py-3">{r.files} <span className="text-muted">· {fmtBytes(r.bytes)}</span></td>
                    <td className="mono px-3 py-3 text-[12px] text-sub">{r.head.slice(0, 12)}</td>
                    <td className="px-5 py-3 text-[12.5px] text-sub">{fmtDate(r.updated)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
