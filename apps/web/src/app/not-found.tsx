import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-paper px-6 text-center">
      <div>
        <p className="mono text-[12px] uppercase tracking-[0.16em] text-muted">404</p>
        <h1 className="mt-2 text-[28px] font-bold tracking-tight">This capsule doesn&rsquo;t exist</h1>
        <p className="mt-2 text-sub">No checkpoint references this page.</p>
        <Link href="/capsules" className="mt-6 inline-block rounded-[10px] bg-ink px-4 py-2 text-[14px] font-semibold text-white">Back to capsules</Link>
      </div>
    </main>
  );
}
