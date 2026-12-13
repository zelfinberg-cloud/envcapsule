import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { CapsuleExplorer } from "@/components/capsule-explorer";
import { PageHeader, SimBanner } from "@/components/ui";
import { capsuleDetail, getCapsule } from "@/server/services/demo";

export default async function CapsulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = getCapsule(id);
  if (!c) notFound();
  const detail = capsuleDetail(c);
  return (
    <AppShell active="/capsules">
      <PageHeader eyebrow={"Capsule · " + c.checkpoints[0]!.capsule_id} title={<span className="mono">{c.name}</span>} sub={c.summary}>
        <a href={"/api/capsules/" + c.id + "/export"} download={c.id + ".capsule"} data-testid="download" className="rounded-[10px] bg-ink px-4 py-2 text-[14px] font-semibold text-white hover:bg-ink/90">Download .capsule</a>
      </PageHeader>
      <div className="space-y-5 px-5 py-6 md:px-10">
        <SimBanner />
        <CapsuleExplorer checkpoints={detail} />
      </div>
    </AppShell>
  );
}
