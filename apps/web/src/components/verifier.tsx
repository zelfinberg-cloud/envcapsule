"use client";

import { useState } from "react";
import { tamperBundle, verifyBundle } from "@envcapsule/core";

type Report = ReturnType<typeof verifyBundle>;

export function Verifier({ samples }: { samples: { id: string; name: string }[] }) {
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [source, setSource] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  async function loadSample(id: string) {
    setBusy(true);
    const res = await fetch("/api/capsules/" + id + "/export");
    setBytes(new Uint8Array(await res.arrayBuffer()));
    setSource(id + ".capsule (simulated sample)");
    setReport(null);
    setBusy(false);
  }
  async function onFile(f: File | undefined) {
    if (!f) return;
    setBytes(new Uint8Array(await f.arrayBuffer()));
    setSource(f.name);
    setReport(null);
  }
  function verify() { if (bytes) setReport(verifyBundle(bytes)); }
  function tamper() { if (bytes) { setBytes(tamperBundle(bytes)); setSource(source.replace(/( \(tampered\))?$/, " (tampered)")); setReport(null); } }
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-[14.5px] font-semibold">1. Choose a capsule</h2>
        <p className="mt-1 text-[13px] text-sub">Verification runs entirely in your browser: tar structure, RFC 8785 hashes, Ed25519 signatures, parent links and every chunk. Nothing is uploaded.</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {samples.map((s) => <button key={s.id} type="button" data-testid={"load-" + s.id} disabled={busy} onClick={() => loadSample(s.id)} className="rounded-[10px] border border-line bg-surface px-3 py-1.5 text-[13px] font-medium hover:bg-paper">Load {s.name}</button>)}
          <label className="cursor-pointer rounded-[10px] bg-ink px-3 py-1.5 text-[13px] font-medium text-white hover:bg-ink/90">
            Open .capsule file
            <input type="file" accept=".capsule,application/x-tar" className="sr-only" data-testid="file-input" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
        </div>
        <p className="mono mt-3 text-[12px] text-muted" data-testid="source">{bytes ? source + " · " + bytes.length.toLocaleString("en-US") + " bytes" : "No capsule loaded."}</p>
        <div className="mt-4 flex gap-2">
          <button type="button" data-testid="verify" disabled={!bytes} onClick={verify} className="rounded-[10px] bg-branch px-4 py-2 text-[14px] font-semibold text-midnight hover:bg-teal-200 disabled:opacity-40">Verify</button>
          <button type="button" data-testid="tamper" disabled={!bytes} onClick={tamper} className="rounded-[10px] border border-line px-4 py-2 text-[14px] font-medium hover:bg-paper disabled:opacity-40">Flip one byte</button>
        </div>
      </section>
      {report && (
        <section data-testid="verify-result" data-overall={report.valid ? "VALID" : "INVALID"} aria-live="polite" className={"rounded-2xl border p-5 " + (report.valid ? "border-emerald-200 bg-emerald-50/60" : "border-red-200 bg-red-50/60")}>
          <p className={"text-[18px] font-bold " + (report.valid ? "text-emerald-800" : "text-red-700")}>{report.valid ? "✓ VALID" : "✗ INVALID"}</p>
          <p className="mt-1 text-[13px] text-sub">{report.checkpoints.length} checkpoint(s), {report.chunks_checked} chunk(s) checked{report.index ? " · capsule " + report.index.name : ""}</p>
          {report.checkpoints.length > 0 && (
            <ul className="mono mt-3 space-y-1 text-[12px]">
              {report.checkpoints.map((c) => <li key={c.seq}>{c.signature_ok && c.parent_ok && c.files_ok ? "✓" : "✗"} #{c.seq} {c.hash.slice(0, 16)} {c.label} <span className="text-muted">[{c.key_id}]</span></li>)}
            </ul>
          )}
          {report.errors.length > 0 && (
            <ul className="mt-3 space-y-1 text-[12.5px] text-red-800">
              {report.errors.slice(0, 8).map((e, i) => <li key={i}><span className="mono font-semibold">{e.code}</span>{e.seq ? " · checkpoint " + e.seq : ""}{e.path ? " · " + e.path : ""}: {e.message}</li>)}
            </ul>
          )}
          <p className="mt-3 text-[12px] text-muted">A valid signature proves integrity. Pin the signer&rsquo;s key id to prove who created it.</p>
        </section>
      )}
    </div>
  );
}
