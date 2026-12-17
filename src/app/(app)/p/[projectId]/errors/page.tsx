"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, ChevronRight, Plus, Repeat2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AgentPill, PageHeader, StatusBadge } from "@/components/ui-kit";
import { useProject } from "@/components/project-context";
import { timeAgo } from "@/lib/format";

interface ErrorListItem {
  id: string;
  title: string;
  fingerprint: string;
  signature: string;
  error_type: string;
  message: string;
  environment: string;
  severity: string;
  status: string;
  recurrence_count: number;
  attempts_count: number;
  failed_attempts_count: number;
  last_seen_at: string;
  last_agent: string;
  file_path: string;
  verified_fix: { fix_summary: string; root_cause: string; verified_by: string; verification_evidence: string } | null;
}

const FILTERS = ["all", "open", "investigating", "resolved"];
const SEVERITY_DOT: Record<string, string> = { critical: "bg-rose-400", high: "bg-orange-400", medium: "bg-amber-400", low: "bg-neutral-500" };

const selectCls =
  "h-9 w-full rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 text-[13px] text-neutral-200 outline-none transition-colors focus:border-white/30";

export default function ErrorsPage() {
  const router = useRouter();
  const { api, href } = useProject();
  const [errors, setErrors] = useState<ErrorListItem[] | null>(null);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: "",
    error_type: "",
    message: "",
    stack_trace: "",
    environment: "Windows 11 · Node 22.14",
    file_path: "",
    severity: "medium",
    agent: "Claude Code",
  });

  const load = useCallback(async () => {
    try {
      const j = await fetch(api("/errors"), { cache: "no-store" }).then((r) => r.json());
      setErrors(j.errors || []);
    } catch {
      toast.error("Failed to load error cases");
      setErrors([]);
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  async function reportError() {
    if (!form.title.trim() && !form.message.trim()) return toast.error("Add a title or an error message");
    setSaving(true);
    try {
      const res = await fetch(api("/errors"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, agent: form.agent, source: "dashboard" }),
      });
      const j = await res.json();
      if (typeof j.error === "string") throw new Error(j.error);
      if (!res.ok) throw new Error("failed");
      const detailId = j.error?.id;
      toast[j.existing ? "info" : "success"](
        j.existing ? `Matched known case ${detailId}` : `Created case file ${detailId}`,
        {
          description: j.existing
            ? j.recurred_after_fix
              ? "It recurred after a verified fix — case reopened for investigation."
              : `Recurrence #${j.error.recurrence_count} tracked on the same fingerprint.`
            : "Fingerprint computed and mirrored into Hindsight memory.",
        }
      );
      setOpen(false);
      setForm({ title: "", error_type: "", message: "", stack_trace: "", environment: "Windows 11 · Node 22.14", file_path: "", severity: "medium", agent: "Claude Code" });
      await load();
      if (detailId) router.push(href(`/errors/${detailId}`));
    } catch (e) {
      toast.error("Could not report error: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  }

  const list = errors || [];
  const visible = list.filter((e) => filter === "all" || e.status === filter);
  const openCount = list.filter((e) => e.status === "open").length;
  const invCount = list.filter((e) => e.status === "investigating").length;
  const resolvedCount = list.filter((e) => e.status === "resolved").length;
  const deadEnds = list.reduce((a, e) => a + e.failed_attempts_count, 0);
  const verified = list.filter((e) => e.verified_fix).length;
  const repeats = list.reduce((a, e) => a + Math.max(0, e.recurrence_count - 1), 0);

  return (
    <div>
      <PageHeader
        eyebrow="Failure memory"
        title="Error Intelligence"
        subtitle="Every failure becomes a case file: deduplicated by fingerprint, with the dead ends already tried and the fix that was actually verified. The next agent recalls this before it starts guessing."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="size-3.5" /> Report error
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card className="py-0">
          <CardContent className="p-4">
            <div className="text-[12px] text-neutral-400">Open cases</div>
            <div className="mt-1.5 text-[24px] font-semibold leading-none tracking-tight text-white">{openCount + invCount}</div>
            <div className="mt-2 text-[11.5px] text-neutral-500">{openCount} open · {invCount} investigating</div>
          </CardContent>
        </Card>
        <Card className="py-0">
          <CardContent className="p-4">
            <div className="text-[12px] text-neutral-400">Verified fixes</div>
            <div className="mt-1.5 text-[24px] font-semibold leading-none tracking-tight text-white">{verified}</div>
            <div className="mt-2 text-[11.5px] text-neutral-500">{resolvedCount} cases resolved</div>
          </CardContent>
        </Card>
        <Card className="py-0">
          <CardContent className="p-4">
            <div className="text-[12px] text-neutral-400">Dead ends remembered</div>
            <div className="mt-1.5 text-[24px] font-semibold leading-none tracking-tight text-white">{deadEnds}</div>
            <div className="mt-2 text-[11.5px] text-neutral-500">approaches agents skip</div>
          </CardContent>
        </Card>
        <Card className="py-0">
          <CardContent className="p-4">
            <div className="text-[12px] text-neutral-400">Repeat occurrences</div>
            <div className="mt-1.5 text-[24px] font-semibold leading-none tracking-tight text-white">{repeats}</div>
            <div className="mt-2 text-[11.5px] text-neutral-500">folded into existing cases</div>
          </CardContent>
        </Card>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => {
          const count = f === "all" ? list.length : list.filter((e) => e.status === f).length;
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12px] capitalize transition-colors ${
                filter === f
                  ? "border-transparent bg-white/[0.1] font-medium text-white"
                  : "border-white/[0.08] text-neutral-400 hover:border-white/[0.16] hover:text-neutral-100"
              }`}
            >
              {f} <span className="text-[11px] opacity-60">{count}</span>
            </button>
          );
        })}
      </div>

      {!errors ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((e) => (
            <Link key={e.id} href={href(`/errors/${e.id}`)} className="group block">
              <Card className="py-0 transition-colors group-hover:border-white/[0.16]">
                <CardContent className="p-5">
                  <div className="flex items-start gap-3">
                    <span className={`mt-2 size-1.5 shrink-0 rounded-full ${SEVERITY_DOT[e.severity] || "bg-neutral-500"}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mono rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[10.5px] text-neutral-400">{e.id}</span>
                        <StatusBadge status={e.status} />
                        <StatusBadge status={e.severity} />
                        {e.recurrence_count > 1 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] px-2 py-0.5 text-[11px] text-neutral-400">
                            <Repeat2 className="size-3" /> recurred ×{e.recurrence_count}
                          </span>
                        )}
                        <span className="mono text-[10.5px] text-neutral-500">{e.error_type}</span>
                      </div>
                      <h3 className="mt-2 text-[15px] font-semibold leading-snug tracking-tight text-neutral-100 group-hover:text-white">{e.title}</h3>
                      <div className="mono mt-1 line-clamp-1 text-[11.5px] text-neutral-500">{e.message}</div>

                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-neutral-500">
                        <span>
                          {e.attempts_count} attempt{e.attempts_count === 1 ? "" : "s"} · {e.failed_attempts_count} dead end{e.failed_attempts_count === 1 ? "" : "s"}
                        </span>
                        <AgentPill name={e.last_agent || "Agent"} />
                        <span>last seen {timeAgo(e.last_seen_at)}</span>
                      </div>

                      {e.verified_fix && (
                        <div className="mt-3 flex items-start gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5 text-[12.5px] leading-relaxed">
                          <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
                          <div className="min-w-0 text-neutral-300">
                            <span className="font-medium text-neutral-100">Verified fix</span>
                            <span className="text-neutral-500"> · {e.verified_fix.verified_by}</span>
                            <span> — {e.verified_fix.fix_summary}</span>
                          </div>
                        </div>
                      )}
                      {!e.verified_fix && e.status !== "resolved" && (
                        <div className="mt-3 rounded-xl border border-dashed border-white/[0.08] px-3.5 py-2.5 text-[12px] text-neutral-500">
                          No verified fix yet{e.failed_attempts_count > 0 ? ` — ${e.failed_attempts_count} approach${e.failed_attempts_count === 1 ? "" : "es"} already ruled out.` : ". First agent to verify a fix teaches the brain."}
                        </div>
                      )}
                    </div>
                    <ChevronRight className="mt-1 size-4 shrink-0 text-neutral-600 transition-transform group-hover:translate-x-0.5 group-hover:text-neutral-300" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
          {visible.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/[0.1] px-4 py-12 text-center text-[13px] text-neutral-500">No {filter} error cases.</div>
          )}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Report an error</DialogTitle>
            <DialogDescription>
              Superior fingerprints the failure, checks whether a case file already exists, and returns the dead ends plus any verified fix. New cases are mirrored into Hindsight.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-1">
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Title</Label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Short symptom, e.g. Build fails with 'Cannot find module @/lib/x'" className="h-9" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Error type</Label>
                <Input value={form.error_type} onChange={(e) => setForm({ ...form, error_type: e.target.value })} placeholder="TypeError" className="h-9" />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Severity</Label>
                <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} className={selectCls}>
                  {["low", "medium", "high", "critical"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Reported by</Label>
                <select value={form.agent} onChange={(e) => setForm({ ...form, agent: e.target.value })} className={selectCls}>
                  {["Claude Code", "Codex", "OpenCode", "Human"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Error message</Label>
              <Textarea value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Paste the exact error output — it is normalised into a fingerprint for dedupe." className="min-h-[66px] font-mono text-[12px]" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Stack trace / repro (optional)</Label>
              <Textarea value={form.stack_trace} onChange={(e) => setForm({ ...form, stack_trace: e.target.value })} placeholder="Top frames or steps to reproduce" className="min-h-[66px] font-mono text-[12px]" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Likely file (optional)</Label>
                <Input value={form.file_path} onChange={(e) => setForm({ ...form, file_path: e.target.value })} placeholder="src/lib/x.ts" className="h-9" />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Environment</Label>
                <Input value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value })} className="h-9" />
              </div>
            </div>
          </div>
          <DialogFooter className="border-white/[0.07] bg-transparent">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={reportError} disabled={saving}>
              {saving ? "Checking memory…" : "Report & check memory"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
