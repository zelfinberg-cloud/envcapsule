import { AppShell } from "@/components/app-shell";
import { PageHeader, SimBanner } from "@/components/ui";
import { Verifier } from "@/components/verifier";
import { demoCapsules } from "@/server/services/demo";

export const metadata = { title: "Verify" };

export default function VerifyPage() {
  return (
    <AppShell active="/verify">
      <PageHeader eyebrow="Offline verification" title="Verify a capsule" sub="Check a .capsule before you restore it. Same algorithm as envcapsule verify." />
      <div className="max-w-4xl space-y-5 px-5 py-6 md:px-10">
        <SimBanner>The sample capsules are fictional and signed with the public demo key. Files you open never leave this browser.</SimBanner>
        <Verifier samples={demoCapsules().map((c) => ({ id: c.id, name: c.name }))} />
      </div>
    </AppShell>
  );
}
