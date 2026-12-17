"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  BrainCircuit,
  Check,
  CircleSlash,
  Clock,
  History,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AgentPill, BackLink, PageHeader, Spinner, StatusBadge } from "@/components/ui-kit";
import { useProject } from "@/components/project-context";
import { formatDateTime, timeAgo } from "@/lib/format";
import type { ErrorCaseDetail } from "@/lib/types";

interface RecallItem {
  id: string;
  text: string;
  type: string;
  context: string;
  mentioned_at: string | null;
}

const ATTEMPT_META: Record<string, { label: string; dot: string; icon: React.ComponentType<{ className?: string }> }> = {
  failed: { label: "Dead end", dot: "bg-rose-400", icon: XCircle },
  partial: { label: "Partial", dot: "bg-amber-400", icon: CircleSlash },
  worked: { label: "Worked · unverified", dot: "bg-emerald-400", icon: Check },
};

const selectCls =
  "h-9 w-full rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 text-[13px] text-neutral-200 outline-none transition-colors focus:border-white/30";

export default function ErrorDetailPage() {
  const params = useParams<{ id: string }>();
  const id = (params?.id || "").toString();
  const { api, href } = useProject();
  const [detail, setDetail] = useState<ErrorCaseDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [attemptOpen, setAttemptOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attemptForm, setAttemptForm] = useState({ agent: "Claude Code", approach: "", command: "", outcome: "failed", failure_reason: "", notes: "" });
  const [verifyForm, setVerifyForm] = useState({
    root_cause: "",
    fix_summary: "",
    fix_steps: "",
    verification: "test",
    verification_evidence: "",
    verified_by: "Claude Code",
    confidence: 92,
  });
  const [recall, setRecall] = useState<RecallItem[] | null>(null);
  const [recalling, setRecalling] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const res = await fetch(api(`/errors/${id}`), { cache: "no-store" });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      const j = await res.json();
      if (j.error && typeof j.error === "object") setDetail(j.error);
      else setNotFound(true);
    } catch {
      toast.error("Failed to load error case");
    }
  }, [id, api]);

  useEffect(() => {
    load();
  }, [load]);

  async function addAttempt() {
    if (!attemptForm.approach.trim()) return toast.error("Describe what was tried");
    setSaving(true);
    try {
      const res = await fetch(api(`/errors/${id}/attempts`), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(attemptForm) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "failed");
      toast.success(`Attempt recorded on ${id}`, {
        description: attemptForm.outcome === "failed" ? "Saved as a dead end — future agents will be warned before retrying it." : "Mirrored into Hindsight memory.",
      });
      setAttemptOpen(false);
      setAttemptForm({ agent: "Claude Code", approach: "", command: "", outcome: "failed", failure_reason: "", notes: "" });
      load();
    } catch (e) {
      toast.error("Could not record attempt: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  }

  async function verifyFix() {
    if (!verifyForm.root_cause.trim() || !verifyForm.fix_summary.trim() || !verifyForm.verification_evidence.trim()) {
      return toast.error("Root cause, fix summary and verification evidence are required");
    }
    setSaving(true);
    try {
      const res = await fetch(api(`/errors/${id}/verify`), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(verifyForm) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "failed");
      setVerifyOpen(false);
      if (j.hindsight?.stored) {
        toast.success(`Fix verified & stored in Hindsight`, {
          description: j.hindsight.pages_refreshed?.length ? `Refreshing living page(s): ${j.hindsight.pages_refreshed.join(", ")}` : "Case resolved; memory updated so the next agent recalls it.",
        });
      } else {
        toast.warning("Fix verified locally — Hindsight sync failed", { description: j.hindsight?.error || "Start Hindsight and retry." });
      }
      setVerifyForm({ root_cause: "", fix_summary: "", fix_steps: "", verification: "test", verification_evidence: "", verified_by: "Claude Code", confidence: 92 });
      load();
    } catch (e) {
      toast.error("Could not verify fix: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  }

  async function recallRelated() {
    if (!detail) return;
    setRecalling(true);
    try {
      const res = await fetch(api("/brain/recall"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: `${detail.title} ${detail.error_type} ${detail.message}`.slice(0, 500) }),
      });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error || "recall failed");
      setRecall(j.results || []);
    } catch (e) {
      toast.error("Hindsight recall failed: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setRecalling(false);
    }
  }

  if (notFound) {
    return (
      <div>
        <BackLink href={href("/errors")}>Error Intelligence</BackLink>
        <div className="rounded-xl border border-dashed border-white/[0.1] px-6 py-16 text-center text-[13px] text-neutral-500">Error case “{id}” was not found.</div>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          <Skeleton className="h-96 rounded-xl xl:col-span-2" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      </div>
    );
  }

  const verified = detail.solutions.length > 0;
  const deadEndCount = detail.attempts.filter((a) => a.outcome === "failed").length;

  return (
    <div>
      <BackLink href="/errors">Error Intelligence</BackLink>
      <PageHeader
        eyebrow={`Error case · ${detail.id}`}
        title={detail.title}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setAttemptOpen(true)}>
              <Plus className="size-3.5" /> Record attempt
            </Button>
            <Button size="sm" onClick={() => setVerifyOpen(true)}>
              <ShieldCheck className="size-3.5" /> Verify fix
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="mono rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[11px] text-neutral-300">{detail.id}</span>
        <StatusBadge status={detail.status} className="h-7 px-3 text-[11.5px]" />
        <StatusBadge status={detail.severity} className="h-7 px-3 text-[11.5px]" />
        <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/[0.08] px-3 text-[11.5px] text-neutral-400">
          <History className="size-3" /> recurred ×{detail.recurrence_count}
        </span>
        <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/[0.08] px-3 text-[11.5px] text-neutral-400">
          <Clock className="size-3" /> last seen {timeAgo(detail.last_seen_at)}
        </span>
        {detail.related_task && (
          <Link href={href("/work")} className="text-[12px] text-neutral-300 underline-offset-4 hover:text-white hover:underline sm:ml-auto">
            Related task {detail.related_task_id} · {detail.related_task.title} →
          </Link>
        )}
      </div>

      {/* Meta */}
      <Card className="mb-3 py-0">
        <CardContent className="grid grid-cols-2 gap-x-6 gap-y-4 p-5 md:grid-cols-4">
          <Meta label="Fingerprint" value={<span className="mono text-[11.5px]">{detail.fingerprint}</span>} />
          <Meta label="Error type" value={detail.error_type} />
          <Meta label="Likely file" value={<span className="mono text-[11.5px]">{detail.file_path || "—"}</span>} />
          <Meta label="First seen" value={formatDateTime(detail.first_seen_at)} />
          <Meta label="Last agent" value={<AgentPill name={detail.last_agent || "Agent"} />} />
          <Meta label="Environment" value={<span className="text-[11.5px]">{detail.environment || "—"}</span>} />
          <Meta label="Resolved" value={detail.resolved_at ? formatDateTime(detail.resolved_at) : "Not yet"} />
          <Meta label="Tags" value={detail.tags.length ? detail.tags.map((t) => `#${t}`).join("  ") : "—"} />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        {/* Left */}
        <div className="space-y-3 xl:col-span-2">
          <Card>
            <div className="border-b border-white/[0.07] px-5 pb-3.5 pt-5">
              <h2 className="text-[14px] font-semibold text-white">Error signature &amp; stack</h2>
            </div>
            <CardContent className="pt-4">
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3 text-[13px] leading-relaxed text-neutral-200">{detail.message}</div>
              {detail.stack_trace && (
                <pre className="scroll-thin mono mt-3 max-h-72 overflow-auto rounded-xl border border-white/[0.07] bg-black/25 p-4 text-[11.5px] leading-relaxed text-neutral-400">{detail.stack_trace}</pre>
              )}
            </CardContent>
          </Card>

          <Card>
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-5 pb-3.5 pt-5">
              <div>
                <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
                  Attempts &amp; dead ends
                  <span className="rounded-full bg-white/[0.06] px-2 text-[11px] font-normal text-neutral-400">{detail.attempts.length}</span>
                </h2>
                <p className="mt-1 text-[12px] text-neutral-500">Failed attempts are kept on purpose — the next agent is told not to retry them.</p>
              </div>
              <Button variant="outline" size="xs" onClick={() => setAttemptOpen(true)} className="shrink-0">
                <Plus className="size-3" /> Add attempt
              </Button>
            </div>
            <CardContent className="pt-1">
              {detail.attempts.length === 0 && (
                <div className="my-4 rounded-xl border border-dashed border-white/[0.1] px-4 py-10 text-center text-[12.5px] leading-relaxed text-neutral-500">
                  No attempts recorded yet. When an agent tries something, it calls <span className="mono">add_debug_attempt</span> so the next agent does not repeat a dead end.
                </div>
              )}
              <div className="divide-y divide-white/[0.06]">
                {detail.attempts.map((a) => {
                  const meta = ATTEMPT_META[a.outcome] || ATTEMPT_META.failed;
                  const Icon = meta.icon;
                  return (
                    <div key={a.id} className="py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 text-[11px] font-medium text-neutral-300">
                            <Icon className="size-3 text-neutral-300" /> {meta.label}
                          </span>
                          <span className="mono text-[11px] text-neutral-500">{a.id}</span>
                          <AgentPill name={a.agent || "Agent"} />
                        </div>
                        <span className="text-[11px] text-neutral-500">{timeAgo(a.created_at)} · {formatDateTime(a.created_at)}</span>
                      </div>
                      <div className="mt-2.5 text-[13.5px] font-medium leading-snug text-neutral-100">{a.approach}</div>
                      {a.command && (
                        <pre className="mono mt-2 overflow-x-auto rounded-lg border border-white/[0.07] bg-black/25 px-3 py-2 text-[11.5px] text-neutral-400">$ {a.command}</pre>
                      )}
                      {a.failure_reason && (
                        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-neutral-300">
                          <XCircle className="mt-0.5 size-3.5 shrink-0 text-rose-400/90" />
                          <span><span className="font-medium text-neutral-100">Why it did not work:</span> {a.failure_reason}</span>
                        </div>
                      )}
                      {a.notes && <div className="mt-2 text-[12.5px] leading-relaxed text-neutral-500">{a.notes}</div>}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right */}
        <div className="space-y-3">
          <Card>
            <CardContent className="p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-white">
                  <ShieldCheck className="size-4 text-neutral-400" /> Verified fix
                </div>
                {verified && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-neutral-400">
                    <span
                      className={`size-1.5 rounded-full ${
                        detail.fix_memory_status === "stored" ? "bg-emerald-400" : detail.fix_memory_status === "failed" ? "bg-rose-400" : "bg-amber-400"
                      }`}
                    />
                    {detail.fix_memory_status === "stored" ? "Stored in Hindsight" : detail.fix_memory_status === "failed" ? "Hindsight sync failed" : "Hindsight sync pending"}
                  </span>
                )}
              </div>

              {verified ? (
                <div className="space-y-4">
                  {detail.solutions.map((s) => (
                    <div key={s.id} className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
                      <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.1em] text-neutral-500">Root cause</div>
                      <p className="text-[13px] leading-relaxed text-neutral-200">{s.root_cause}</p>
                      <div className="mb-1 mt-4 text-[11px] font-medium uppercase tracking-[0.1em] text-neutral-500">Fix</div>
                      <p className="text-[13px] leading-relaxed text-neutral-100">{s.fix_summary}</p>
                      {s.fix_steps && (
                        <>
                          <div className="mb-1 mt-4 text-[11px] font-medium uppercase tracking-[0.1em] text-neutral-500">Steps</div>
                          <pre className="mono whitespace-pre-wrap rounded-lg border border-white/[0.07] bg-black/25 p-3 text-[11.5px] leading-relaxed text-neutral-400">{s.fix_steps}</pre>
                        </>
                      )}
                      <div className="mb-1.5 mt-4 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.1em] text-neutral-500">
                        Verification <span className="rounded-full border border-white/[0.08] px-2 py-0.5 text-[10.5px] normal-case tracking-normal text-neutral-300">{s.verification}</span>
                      </div>
                      <div className="flex items-start gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-neutral-200">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
                        <span>{s.verification_evidence}</span>
                      </div>
                      <div className="mt-3.5 flex items-center justify-between text-[11.5px] text-neutral-500">
                        <AgentPill name={s.verified_by || "Agent"} />
                        <span>{formatDateTime(s.verified_at)}</span>
                      </div>
                      <div className="mt-3 flex items-center gap-2.5">
                        <span className="text-[11px] text-neutral-500">Confidence</span>
                        <Progress value={s.confidence} className="h-1.5 flex-1" />
                        <span className="mono text-[11px] text-neutral-500">{s.confidence}%</span>
                      </div>
                    </div>
                  ))}
                  <Button variant="outline" size="sm" onClick={() => setVerifyOpen(true)} className="w-full">
                    <Plus className="size-3.5" /> Add another verified fix
                  </Button>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-white/[0.1] px-4 py-8 text-center">
                  <ShieldCheck className="mx-auto mb-2.5 size-5 text-neutral-500" />
                  <div className="text-[13px] font-medium text-neutral-100">No verified fix yet</div>
                  <p className="mx-auto mt-1.5 max-w-[250px] text-[12px] leading-relaxed text-neutral-500">
                    Agents see the {deadEndCount} dead end{deadEndCount === 1 ? "" : "s"} above and are told nothing is verified.
                  </p>
                  <Button size="sm" onClick={() => setVerifyOpen(true)} className="mt-4">
                    <ShieldCheck className="size-3.5" /> Verify the fix
                  </Button>
                </div>
              )}
              <p className="mt-4 text-[11.5px] leading-relaxed text-neutral-500">
                A fix only enters the brain through <span className="mono text-neutral-400">verify_fix</span> with recorded evidence. That is retained into Hindsight and refreshes the “Known Failure Patterns” page.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-white">
                  <BrainCircuit className="size-4 text-neutral-400" /> Recall from the brain
                </div>
                <Button variant="outline" size="xs" onClick={recallRelated} disabled={recalling}>
                  {recalling ? <Loader2 className="size-3 animate-spin" /> : <Search className="size-3" />} Search memory
                </Button>
              </div>
              <p className="text-[12px] leading-relaxed text-neutral-500">Semantic recall in Hindsight — finds similar failures even when the wording differs.</p>
              {recalling && (
                <div className="mt-3 flex items-center gap-2 text-[12.5px] text-neutral-400">
                  <Spinner /> Searching bank…
                </div>
              )}
              {recall && !recalling && (
                <div className="mt-3 space-y-2">
                  {recall.length === 0 && <div className="rounded-lg border border-dashed border-white/[0.1] px-3 py-5 text-center text-[12px] text-neutral-500">No related memories found.</div>}
                  {recall.slice(0, 5).map((r) => (
                    <div key={r.id} className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
                      <div className="mb-1 flex items-center justify-between text-[10.5px] text-neutral-500">
                        <span className="capitalize">{r.type}</span>
                        <span>{timeAgo(r.mentioned_at)}</span>
                      </div>
                      <div className="line-clamp-4 text-[12px] leading-relaxed text-neutral-300">{r.text}</div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Attempt dialog */}
      <Dialog open={attemptOpen} onOpenChange={setAttemptOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Record a debugging attempt on {detail.id}</DialogTitle>
            <DialogDescription>
              Failed attempts become dead ends the next agent sees before trying anything. Mirrored into Hindsight as an experience memory.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-1">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Agent</Label>
                <select value={attemptForm.agent} onChange={(e) => setAttemptForm({ ...attemptForm, agent: e.target.value })} className={selectCls}>
                  {["Claude Code", "Codex", "OpenCode", "Human"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Outcome</Label>
                <select value={attemptForm.outcome} onChange={(e) => setAttemptForm({ ...attemptForm, outcome: e.target.value })} className={selectCls}>
                  <option value="failed" className="bg-zinc-900">Failed — dead end</option>
                  <option value="partial" className="bg-zinc-900">Partial progress</option>
                  <option value="worked" className="bg-zinc-900">Worked — not yet verified</option>
                </select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">What was tried</Label>
              <Textarea value={attemptForm.approach} onChange={(e) => setAttemptForm({ ...attemptForm, approach: e.target.value })} placeholder="e.g. Polled recall 3× with 200ms sleep" className="min-h-[60px]" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Command (optional)</Label>
              <Input value={attemptForm.command} onChange={(e) => setAttemptForm({ ...attemptForm, command: e.target.value })} placeholder="npm run check:recall" className="h-9 font-mono text-[12px]" />
            </div>
            {attemptForm.outcome !== "worked" && (
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Why it did not work</Label>
                <Textarea value={attemptForm.failure_reason} onChange={(e) => setAttemptForm({ ...attemptForm, failure_reason: e.target.value })} placeholder="Observed reason — this is what stops the next agent from repeating it." className="min-h-[60px]" />
              </div>
            )}
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Notes (optional)</Label>
              <Textarea value={attemptForm.notes} onChange={(e) => setAttemptForm({ ...attemptForm, notes: e.target.value })} className="min-h-[52px]" />
            </div>
          </div>
          <DialogFooter className="border-white/[0.07] bg-transparent">
            <Button variant="ghost" onClick={() => setAttemptOpen(false)}>Cancel</Button>
            <Button onClick={addAttempt} disabled={saving}>
              {saving ? "Saving…" : "Record attempt"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Verify dialog */}
      <Dialog open={verifyOpen} onOpenChange={setVerifyOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Verify a fix for {detail.id}</DialogTitle>
            <DialogDescription>
              Evidence is mandatory. On submit the case is resolved, the full narrative is synchronously retained in Hindsight, and the failure-pattern Page is refreshed in the background.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-1">
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Root cause</Label>
              <Textarea value={verifyForm.root_cause} onChange={(e) => setVerifyForm({ ...verifyForm, root_cause: e.target.value })} placeholder="Why did the failure happen?" className="min-h-[58px]" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Fix summary</Label>
              <Textarea value={verifyForm.fix_summary} onChange={(e) => setVerifyForm({ ...verifyForm, fix_summary: e.target.value })} placeholder="The change that actually works" className="min-h-[58px]" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Fix steps (optional)</Label>
              <Textarea value={verifyForm.fix_steps} onChange={(e) => setVerifyForm({ ...verifyForm, fix_steps: e.target.value })} placeholder={"1) …\n2) …"} className="min-h-[62px] font-mono text-[12px]" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Verification type</Label>
                <select value={verifyForm.verification} onChange={(e) => setVerifyForm({ ...verifyForm, verification: e.target.value })} className={selectCls}>
                  {["test", "load-test", "manual", "shell-check"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Verified by</Label>
                <select value={verifyForm.verified_by} onChange={(e) => setVerifyForm({ ...verifyForm, verified_by: e.target.value })} className={selectCls}>
                  {["Claude Code", "Codex", "OpenCode", "Human"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Confidence · {verifyForm.confidence}%</Label>
                <input type="range" min={40} max={100} value={verifyForm.confidence} onChange={(e) => setVerifyForm({ ...verifyForm, confidence: Number(e.target.value) })} className="mt-2 w-full accent-white" />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Verification evidence</Label>
              <Textarea value={verifyForm.verification_evidence} onChange={(e) => setVerifyForm({ ...verifyForm, verification_evidence: e.target.value })} placeholder="What did you run and see? e.g. test: 24/24 runs returned the memory immediately after sync retain." className="min-h-[64px]" />
            </div>
          </div>
          <DialogFooter className="border-white/[0.07] bg-transparent">
            <Button variant="ghost" onClick={() => setVerifyOpen(false)}>Cancel</Button>
            <Button onClick={verifyFix} disabled={saving}>
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />} {saving ? "Storing in Hindsight…" : "Verify & retain in Hindsight"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-[10.5px] font-medium uppercase tracking-[0.1em] text-neutral-500">{label}</div>
      <div className="truncate text-[12.5px] text-neutral-200">{value}</div>
    </div>
  );
}
