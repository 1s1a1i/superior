"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  BrainCircuit,
  CheckCircle2,
  CircleSlash,
  Clock,
  FileCode2,
  Fingerprint,
  History,
  Lightbulb,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AgentPill, BackLink, PageHeader, Spinner, StatusBadge } from "@/components/ui-kit";
import { formatDateTime, timeAgo } from "@/lib/format";
import type { ErrorCaseDetail } from "@/lib/types";

interface RecallItem {
  id: string;
  text: string;
  type: string;
  context: string;
  mentioned_at: string | null;
}

const ATTEMPT_META: Record<string, { label: string; cls: string; icon: React.ComponentType<{ className?: string }> }> = {
  failed: { label: "Dead end", cls: "border-rose-500/25 bg-rose-500/10 text-rose-300", icon: XCircle },
  partial: { label: "Partial", cls: "border-amber-500/25 bg-amber-500/10 text-amber-300", icon: CircleSlash },
  worked: { label: "Worked · unverified", cls: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300", icon: CheckCircle2 },
};

export default function ErrorDetailPage() {
  const params = useParams<{ id: string }>();
  const id = (params?.id || "").toString();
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
      const res = await fetch(`/api/errors/${id}`, { cache: "no-store" });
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
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function addAttempt() {
    if (!attemptForm.approach.trim()) return toast.error("Describe what was tried");
    setSaving(true);
    try {
      const res = await fetch(`/api/errors/${id}/attempts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(attemptForm) });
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
      const res = await fetch(`/api/errors/${id}/verify`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(verifyForm) });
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
      const res = await fetch("/api/brain/recall", {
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
        <BackLink href="/errors">Error Intelligence</BackLink>
        <div className="rounded-xl border border-dashed border-white/10 px-6 py-16 text-center text-[13px] text-muted-foreground">Error case “{id}” was not found.</div>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-24 w-full" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Skeleton className="h-96 lg:col-span-2" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }

  const verified = detail.solutions.length > 0;

  return (
    <div>
      <BackLink href="/errors">Error Intelligence</BackLink>
      <PageHeader
        eyebrow={`Error case · ${detail.id}`}
        title={detail.title}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setAttemptOpen(true)} className="h-8 border-white/10 bg-white/[0.03]">
              <Plus className="size-3.5" /> Record attempt
            </Button>
            <Button size="sm" onClick={() => setVerifyOpen(true)} className="h-8 bg-emerald-500 text-zinc-950 hover:bg-emerald-400">
              <ShieldCheck className="size-3.5" /> Verify fix
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="mono rounded-md bg-white/[0.06] px-2 py-1 text-[11px] text-foreground/90">{detail.id}</span>
        <StatusBadge status={detail.status} className="h-6 px-2.5 text-[11px]" />
        <StatusBadge status={detail.severity} className="h-6 px-2.5 text-[11px]" />
        <Badge variant="outline" className="h-6 border-white/10 bg-white/[0.03] px-2.5 text-[11px] text-muted-foreground">
          <History className="mr-1 size-3" /> recurred ×{detail.recurrence_count}
        </Badge>
        <Badge variant="outline" className="h-6 border-white/10 bg-white/[0.03] px-2.5 text-[11px] text-muted-foreground">
          <Clock className="mr-1 size-3" /> last seen {timeAgo(detail.last_seen_at)}
        </Badge>
        {detail.related_task && (
          <Link href="/work" className="ml-auto text-[11.5px] text-indigo-300 hover:text-indigo-200">
            Related task: {detail.related_task_id} · {detail.related_task.title} →
          </Link>
        )}
      </div>

      {/* Meta grid */}
      <Card className="mb-4 border-white/8 bg-card/70 py-0">
        <CardContent className="grid grid-cols-2 gap-x-6 gap-y-3 p-4 md:grid-cols-4">
          <Meta icon={Fingerprint} label="Fingerprint" value={<span className="mono text-[11.5px]">{detail.fingerprint}</span>} />
          <Meta icon={Terminal} label="Error type" value={detail.error_type} />
          <Meta icon={FileCode2} label="Likely file" value={<span className="mono text-[11.5px]">{detail.file_path || "—"}</span>} />
          <Meta icon={Clock} label="First seen" value={formatDateTime(detail.first_seen_at)} />
          <Meta icon={Sparkles} label="Last agent" value={<AgentPill name={detail.last_agent || "Agent"} />} />
          <Meta icon={BrainCircuit} label="Environment" value={<span className="text-[11.5px]">{detail.environment || "—"}</span>} />
          <Meta icon={History} label="Resolved" value={detail.resolved_at ? formatDateTime(detail.resolved_at) : "Not yet"} />
          <Meta icon={Lightbulb} label="Tags" value={detail.tags.length ? detail.tags.map((t) => `#${t}`).join("  ") : "—"} />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Left column */}
        <div className="space-y-4 lg:col-span-2">
          <Card className="border-white/8 bg-card/80">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-[14px] text-white">
                <Terminal className="size-3.5 text-indigo-300" /> Error signature &amp; stack
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg border border-white/8 bg-black/30 px-3 py-2.5 text-[12.5px] leading-relaxed text-foreground/90">{detail.message}</div>
              {detail.stack_trace && (
                <pre className="scroll-thin mono mt-3 max-h-72 overflow-auto rounded-lg border border-white/8 bg-black/40 p-3 text-[11.5px] leading-relaxed text-foreground/75">{detail.stack_trace}</pre>
              )}
            </CardContent>
          </Card>

          <Card className="border-white/8 bg-card/80">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-[14px] text-white">
                  <History className="size-3.5 text-amber-300" /> Attempts &amp; dead ends
                  <span className="rounded-md bg-white/[0.06] px-1.5 text-[10.5px] font-normal text-muted-foreground">{detail.attempts.length}</span>
                </CardTitle>
                <Button variant="ghost" size="sm" onClick={() => setAttemptOpen(true)} className="h-7 px-2 text-[11.5px] text-indigo-300 hover:text-indigo-200">
                  <Plus className="size-3" /> Add attempt
                </Button>
              </div>
              <p className="text-[11.5px] text-muted-foreground">Failed attempts are kept on purpose — the next agent is told not to retry them.</p>
            </CardHeader>
            <CardContent>
              {detail.attempts.length === 0 && (
                <div className="rounded-lg border border-dashed border-white/10 px-4 py-8 text-center text-[12.5px] text-muted-foreground">
                  No attempts recorded yet. When an agent tries something, it calls <span className="mono">add_debug_attempt</span> so the next agent does not repeat a dead end.
                </div>
              )}
              <div className="relative space-y-3">
                {detail.attempts.map((a) => {
                  const meta = ATTEMPT_META[a.outcome] || ATTEMPT_META.failed;
                  const Icon = meta.icon;
                  return (
                    <div key={a.id} className="rounded-xl border border-white/8 bg-white/[0.02] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className={`h-5 gap-1 rounded-md px-1.5 text-[10.5px] ${meta.cls}`}>
                            <Icon className="size-3" /> {meta.label}
                          </Badge>
                          <span className="mono text-[10.5px] text-muted-foreground">{a.id}</span>
                          <AgentPill name={a.agent || "Agent"} />
                        </div>
                        <span className="text-[10.5px] text-muted-foreground">{timeAgo(a.created_at)} · {formatDateTime(a.created_at)}</span>
                      </div>
                      <div className="mt-2 text-[13px] font-medium leading-snug text-foreground">{a.approach}</div>
                      {a.command && (
                        <pre className="mono mt-2 overflow-x-auto rounded-md border border-white/8 bg-black/35 px-2.5 py-1.5 text-[11px] text-foreground/75">$ {a.command}</pre>
                      )}
                      {a.failure_reason && (
                        <div className="mt-2 flex items-start gap-2 rounded-lg border border-rose-500/15 bg-rose-500/[0.05] px-3 py-2 text-[12px] leading-relaxed text-rose-200/90">
                          <XCircle className="mt-0.5 size-3.5 shrink-0 text-rose-300" />
                          <span><span className="font-medium text-rose-200">Why it did not work:</span> {a.failure_reason}</span>
                        </div>
                      )}
                      {a.notes && <div className="mt-2 text-[12px] leading-relaxed text-muted-foreground">{a.notes}</div>}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-4">
          <Card className={`${verified ? "border-emerald-500/25 bg-emerald-500/[0.035]" : "border-dashed border-white/12 bg-card/60"} py-0`}>
            <CardContent className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-white">
                  <ShieldCheck className={`size-4 ${verified ? "text-emerald-300" : "text-muted-foreground"}`} /> Verified fix
                </div>
                {verified && (
                  <Badge variant="outline" className="h-5 border-emerald-500/25 bg-emerald-500/10 px-1.5 text-[10px] text-emerald-300">
                    Stored in Hindsight
                  </Badge>
                )}
              </div>

              {verified ? (
                <div className="space-y-4">
                  {detail.solutions.map((s) => (
                    <div key={s.id} className="rounded-xl border border-emerald-500/15 bg-black/20 p-3.5">
                      <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-emerald-300/80">Root cause</div>
                      <p className="text-[12.5px] leading-relaxed text-foreground/90">{s.root_cause}</p>
                      <div className="mb-1 mt-3 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-emerald-300/80">Fix</div>
                      <p className="text-[12.5px] leading-relaxed text-foreground/95">{s.fix_summary}</p>
                      {s.fix_steps && (
                        <>
                          <div className="mb-1 mt-3 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">Steps</div>
                          <pre className="mono whitespace-pre-wrap rounded-lg border border-white/8 bg-black/35 p-2.5 text-[11px] leading-relaxed text-foreground/80">{s.fix_steps}</pre>
                        </>
                      )}
                      <div className="mb-1 mt-3 flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
                        Verification <StatusBadge status="resolved" label={s.verification} className="normal-case" />
                      </div>
                      <div className="rounded-lg border border-emerald-500/15 bg-emerald-500/[0.05] px-3 py-2 text-[12px] leading-relaxed text-emerald-100/90">{s.verification_evidence}</div>
                      <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                        <AgentPill name={s.verified_by || "Agent"} />
                        <span>{formatDateTime(s.verified_at)}</span>
                      </div>
                      <div className="mt-2.5 flex items-center gap-2">
                        <span className="text-[10.5px] text-muted-foreground">Confidence</span>
                        <Progress value={s.confidence} className="h-1.5 flex-1" />
                        <span className="mono text-[10.5px] text-muted-foreground">{s.confidence}%</span>
                      </div>
                    </div>
                  ))}
                  <Button variant="outline" size="sm" onClick={() => setVerifyOpen(true)} className="h-8 w-full border-white/10 bg-white/[0.03] text-[12px]">
                    <Plus className="size-3.5" /> Add another verified fix
                  </Button>
                </div>
              ) : (
                <div>
                  <div className="rounded-xl border border-dashed border-white/10 px-3 py-5 text-center">
                    <ShieldCheck className="mx-auto mb-2 size-6 text-muted-foreground/60" />
                    <div className="text-[12.5px] font-medium text-foreground/90">No verified fix yet</div>
                    <p className="mx-auto mt-1 max-w-[240px] text-[11.5px] leading-relaxed text-muted-foreground">
                      Agents see the {detail.attempts.filter((a) => a.outcome === "failed").length} dead end{detail.attempts.filter((a) => a.outcome === "failed").length === 1 ? "" : "s"} above and are told nothing is verified.
                    </p>
                    <Button size="sm" onClick={() => setVerifyOpen(true)} className="mt-3 h-8 bg-emerald-500 text-zinc-950 hover:bg-emerald-400">
                      <ShieldCheck className="size-3.5" /> Verify the fix
                    </Button>
                  </div>
                </div>
              )}
              <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground/80">
                A fix only enters the brain through <span className="mono">verify_fix</span> with recorded evidence. That is retained into Hindsight and refreshes the “Known Failure Patterns” page.
              </p>
            </CardContent>
          </Card>

          <Card className="border-white/8 bg-card/80">
            <CardContent className="p-4">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-white">
                  <BrainCircuit className="size-4 text-fuchsia-300" /> Recall from the brain
                </div>
                <Button variant="ghost" size="sm" onClick={recallRelated} disabled={recalling} className="h-7 px-2 text-[11.5px] text-indigo-300 hover:text-indigo-200">
                  {recalling ? <Loader2 className="size-3 animate-spin" /> : <Search className="size-3" />} Search memory
                </Button>
              </div>
              <p className="text-[11.5px] leading-relaxed text-muted-foreground">Semantic recall in Hindsight — finds similar failures even when the wording differs.</p>
              {recalling && (
                <div className="mt-3 flex items-center gap-2 text-[12px] text-muted-foreground">
                  <Spinner /> Searching bank…
                </div>
              )}
              {recall && !recalling && (
                <div className="mt-3 space-y-2">
                  {recall.length === 0 && <div className="rounded-lg border border-dashed border-white/10 px-3 py-4 text-center text-[11.5px] text-muted-foreground">No related memories found.</div>}
                  {recall.slice(0, 5).map((r) => (
                    <div key={r.id} className="rounded-lg border border-white/8 bg-white/[0.025] p-2.5">
                      <div className="mb-1 flex items-center justify-between">
                        <Badge variant="outline" className="h-4.5 border-white/10 px-1.5 text-[9.5px] capitalize text-muted-foreground">{r.type}</Badge>
                        <span className="text-[10px] text-muted-foreground">{timeAgo(r.mentioned_at)}</span>
                      </div>
                      <div className="line-clamp-4 text-[11.5px] leading-relaxed text-foreground/85">{r.text}</div>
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
        <DialogContent className="border-white/10 bg-card sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle className="text-white">Record a debugging attempt on {detail.id}</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Failed attempts become dead ends the next agent sees before trying anything. Mirrored into Hindsight as an experience memory.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3.5 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-muted-foreground">Agent</Label>
                <select value={attemptForm.agent} onChange={(e) => setAttemptForm({ ...attemptForm, agent: e.target.value })} className="h-8 rounded-lg border border-white/10 bg-white/[0.03] px-2 text-[12.5px] outline-none">
                  {["Claude Code", "Codex", "OpenCode", "Human"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-muted-foreground">Outcome</Label>
                <select value={attemptForm.outcome} onChange={(e) => setAttemptForm({ ...attemptForm, outcome: e.target.value })} className="h-8 rounded-lg border border-white/10 bg-white/[0.03] px-2 text-[12.5px] outline-none">
                  <option value="failed" className="bg-zinc-900">Failed — dead end</option>
                  <option value="partial" className="bg-zinc-900">Partial progress</option>
                  <option value="worked" className="bg-zinc-900">Worked — not yet verified</option>
                </select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-muted-foreground">What was tried</Label>
              <Textarea value={attemptForm.approach} onChange={(e) => setAttemptForm({ ...attemptForm, approach: e.target.value })} placeholder="e.g. Polled recall 3× with 200ms sleep" className="min-h-[60px] border-white/10 bg-white/[0.03]" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-muted-foreground">Command (optional)</Label>
              <Input value={attemptForm.command} onChange={(e) => setAttemptForm({ ...attemptForm, command: e.target.value })} placeholder="npm run check:recall" className="border-white/10 bg-white/[0.03] font-mono text-[12px]" />
            </div>
            {attemptForm.outcome !== "worked" && (
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-muted-foreground">Why it did not work</Label>
                <Textarea value={attemptForm.failure_reason} onChange={(e) => setAttemptForm({ ...attemptForm, failure_reason: e.target.value })} placeholder="Observed reason — this is what stops the next agent from repeating it." className="min-h-[60px] border-white/10 bg-white/[0.03]" />
              </div>
            )}
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-muted-foreground">Notes (optional)</Label>
              <Textarea value={attemptForm.notes} onChange={(e) => setAttemptForm({ ...attemptForm, notes: e.target.value })} className="min-h-[52px] border-white/10 bg-white/[0.03]" />
            </div>
          </div>
          <DialogFooter className="border-white/8 bg-transparent">
            <Button variant="ghost" onClick={() => setAttemptOpen(false)}>Cancel</Button>
            <Button onClick={addAttempt} disabled={saving} className="bg-indigo-500 text-white hover:bg-indigo-400">
              {saving ? "Saving…" : "Record attempt"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Verify dialog */}
      <Dialog open={verifyOpen} onOpenChange={setVerifyOpen}>
        <DialogContent className="border-white/10 bg-card sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle className="text-white">Verify a fix for {detail.id}</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Evidence is mandatory. On submit the case is resolved, the full narrative is synchronously retained in Hindsight, and the failure-pattern Page is refreshed in the background.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3.5 py-1">
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-muted-foreground">Root cause</Label>
              <Textarea value={verifyForm.root_cause} onChange={(e) => setVerifyForm({ ...verifyForm, root_cause: e.target.value })} placeholder="Why did the failure happen?" className="min-h-[58px] border-white/10 bg-white/[0.03]" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-muted-foreground">Fix summary</Label>
              <Textarea value={verifyForm.fix_summary} onChange={(e) => setVerifyForm({ ...verifyForm, fix_summary: e.target.value })} placeholder="The change that actually works" className="min-h-[58px] border-white/10 bg-white/[0.03]" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-muted-foreground">Fix steps (optional)</Label>
              <Textarea value={verifyForm.fix_steps} onChange={(e) => setVerifyForm({ ...verifyForm, fix_steps: e.target.value })} placeholder={"1) …\n2) …"} className="min-h-[62px] border-white/10 bg-white/[0.03] font-mono text-[12px]" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-muted-foreground">Verification type</Label>
                <select value={verifyForm.verification} onChange={(e) => setVerifyForm({ ...verifyForm, verification: e.target.value })} className="h-8 rounded-lg border border-white/10 bg-white/[0.03] px-2 text-[12.5px] outline-none">
                  {["test", "load-test", "manual", "shell-check"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-muted-foreground">Verified by</Label>
                <select value={verifyForm.verified_by} onChange={(e) => setVerifyForm({ ...verifyForm, verified_by: e.target.value })} className="h-8 rounded-lg border border-white/10 bg-white/[0.03] px-2 text-[12.5px] outline-none">
                  {["Claude Code", "Codex", "OpenCode", "Human"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-muted-foreground">Confidence · {verifyForm.confidence}%</Label>
                <input type="range" min={40} max={100} value={verifyForm.confidence} onChange={(e) => setVerifyForm({ ...verifyForm, confidence: Number(e.target.value) })} className="mt-2 accent-emerald-400" />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-muted-foreground">Verification evidence</Label>
              <Textarea value={verifyForm.verification_evidence} onChange={(e) => setVerifyForm({ ...verifyForm, verification_evidence: e.target.value })} placeholder="What did you run and see? e.g. test: 24/24 runs returned the memory immediately after sync retain." className="min-h-[64px] border-white/10 bg-white/[0.03]" />
            </div>
          </div>
          <DialogFooter className="border-white/8 bg-transparent">
            <Button variant="ghost" onClick={() => setVerifyOpen(false)}>Cancel</Button>
            <Button onClick={verifyFix} disabled={saving} className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400">
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />} {saving ? "Storing in Hindsight…" : "Verify & retain in Hindsight"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Meta({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-0.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/75">
        <Icon className="size-3" /> {label}
      </div>
      <div className="truncate text-[12px] text-foreground/90">{value}</div>
    </div>
  );
}
