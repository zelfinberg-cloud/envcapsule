"use client";

import { useState } from "react";
import type { CheckpointView } from "@/server/services/demo";

const STATUS: Record<string, string> = { added: "bg-emerald-50 text-emerald-800 ring-emerald-200", modified: "bg-sky-50 text-sky-800 ring-sky-200", removed: "bg-red-50 text-red-700 ring-red-200" };

export function CapsuleExplorer({ checkpoints }: { checkpoints: CheckpointView[] }) {
  const [sel, setSel] = useState(checkpoints.length - 1);
  const cp = checkpoints[sel]!;
  const [file, setFile] = useState<string | null>(null);
  const change = cp.diff.changes.find((c) => c.path === file) ?? cp.diff.changes[0];
  return (
    <div className="grid gap-5 xl:grid-cols-[300px_1fr]">
      <section aria-label="Checkpoint timeline" className="rounded-2xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <h2 className="px-1 text-[14.5px] font-semibold">Timeline</h2>
        <ol className="relative mt-3 space-y-1" data-testid="timeline">
          {checkpoints.map((c, i) => {
            const handoff = i > 0 && checkpoints[i - 1]!.provider !== c.provider;
            return (
              <li key={c.seq}>
                {handoff && <p data-testid="handoff" className="mono mb-1 ml-8 text-[10.5px] uppercase tracking-[0.12em] text-teal-700">↳ handoff to {c.provider}</p>}
                <button type="button" data-testid="timeline-item" aria-pressed={i === sel} onClick={() => { setSel(i); setFile(null); }} className={"group flex w-full gap-3 rounded-xl px-2 py-2 text-left transition " + (i === sel ? "bg-teal-50 ring-1 ring-teal-200" : "hover:bg-paper")}>
                  <span className={"mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold " + (i === sel ? "bg-teal-600 text-white" : "bg-slate-200 text-slate-700")}>{c.seq}</span>
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-medium leading-snug text-ink">{c.label}</span>
                    <span className="mono mt-0.5 block text-[11px] text-muted">{c.created_at.slice(0, 16).replace("T", " ")} · {c.hash.slice(0, 10)}</span>
                    <span className="mt-0.5 block text-[11.5px] text-sub">{c.provider}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
      <div className="min-w-0 space-y-5">
        <section className="rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)]" data-testid="diff-viewer">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
            <h2 className="text-[14.5px] font-semibold">Changes in #{cp.seq} {cp.seq > 1 ? "vs #" + (cp.seq - 1) : "(initial snapshot)"}</h2>
            <p data-testid="diff-summary" className="tabular text-[12.5px] text-sub">{cp.diff.summary.added} added · {cp.diff.summary.modified} modified · {cp.diff.summary.removed} removed · <span className="text-emerald-700">+{cp.diff.summary.additions}</span> <span className="text-red-600">−{cp.diff.summary.deletions}</span></p>
          </div>
          <div className="grid md:grid-cols-[240px_1fr]">
            <ul className="border-b border-line p-2 md:border-b-0 md:border-r" aria-label="Changed files">
              {cp.diff.changes.map((c) => (
                <li key={c.path}>
                  <button type="button" data-testid="diff-file" aria-pressed={change?.path === c.path} onClick={() => setFile(c.path)} className={"flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] " + (change?.path === c.path ? "bg-paper font-medium" : "hover:bg-paper")}>
                    <span className={"rounded px-1.5 py-px text-[10px] font-semibold uppercase ring-1 " + STATUS[c.status]}>{c.status[0]}</span>
                    <span className="mono min-w-0 flex-1 truncate">{c.path}</span>
                  </button>
                </li>
              ))}
              {cp.diff.unchanged > 0 && <li className="px-2 py-1.5 text-[12px] text-muted">{cp.diff.unchanged} unchanged</li>}
            </ul>
            <div className="min-w-0 overflow-x-auto">
              {change ? (
                <pre data-testid="diff-lines" className="mono min-w-max py-2 text-[12px] leading-[1.6]">
                  {change.binary ? <span className="px-4 text-muted">Binary or large file: hashes only.</span> : change.lines.map((l, i) => (
                    <div key={i} className={l.op === "add" ? "bg-emerald-50 text-emerald-900" : l.op === "del" ? "bg-red-50 text-red-800" : "text-sub"}>
                      <span className="inline-block w-8 select-none pr-2 text-right text-muted" aria-hidden="true">{l.op === "add" ? "+" : l.op === "del" ? "−" : " "}</span>{l.text || " "}
                    </div>
                  ))}
                </pre>
              ) : <p className="p-5 text-[13px] text-muted">No file changes.</p>}
            </div>
          </div>
        </section>
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-line bg-surface p-5" data-testid="env-manifest">
            <h2 className="text-[14.5px] font-semibold">Environment manifest</h2>
            <dl className="mt-3 grid grid-cols-[120px_1fr] gap-y-1.5 text-[12.5px]">
              <dt className="text-muted">Runtimes</dt><dd className="mono">{Object.entries(cp.environment.runtimes).map(([k, v]) => k + " " + v).join(" · ")}</dd>
              <dt className="text-muted">Lockfiles</dt><dd className="mono break-all">{cp.environment.lockfiles.map((l) => l.path + " " + l.sha256.slice(0, 10)).join(", ") || "none"}</dd>
              <dt className="text-muted">Env names</dt><dd className="mono break-words">{cp.environment.env_var_names.join(", ")}</dd>
              <dt className="text-muted">Secrets</dt><dd className="mono break-words text-amber-800">{cp.environment.secret_names.join(", ") || "none"} <span className="font-sans text-muted">(names only, values never stored)</span></dd>
              <dt className="text-muted">Redacted files</dt><dd className="mono">{cp.environment.redacted_files.join(", ") || "none"}</dd>
            </dl>
          </section>
          <section className="rounded-2xl border border-line bg-surface p-5" data-testid="resume-plan">
            <h2 className="text-[14.5px] font-semibold">Resume plan</h2>
            <ol className="mono mt-3 space-y-1 text-[12.5px]">
              {cp.resume.setup.map((s, i) => <li key={i}><span className="text-muted">{i + 1}.</span> {s}</li>)}
              <li className="text-teal-800">▶ {cp.resume.entrypoint}</li>
            </ol>
            <p className="mt-3 text-[12px] text-muted">Restores files and this plan. Running processes and memory are not captured.</p>
            <h3 className="mt-4 text-[13px] font-semibold">Task state</h3>
            <pre className="mono mt-1 max-h-40 overflow-auto rounded-lg bg-paper p-2 text-[11px] leading-relaxed text-sub">{JSON.stringify(cp.task, null, 2)}</pre>
          </section>
        </div>
        <section className="rounded-2xl border border-line bg-surface p-5" data-testid="command-log">
          <h2 className="text-[14.5px] font-semibold">Command log <span className="font-normal text-muted">({cp.commands.length})</span></h2>
          <ol className="mono mt-3 space-y-1 text-[12px]">
            {cp.commands.map((c) => (
              <li key={c.seq} className="flex gap-3"><span className="w-6 text-right text-muted">{c.seq}</span><span className={c.exit_code === 0 ? "text-emerald-700" : "text-red-600"}>{c.exit_code === 0 ? "✓" : "✗ " + c.exit_code}</span><span className="min-w-0 break-all">$ {c.cmd}</span></li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
