"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AgentPill, PageHeader, StatusBadge } from "@/components/ui-kit";
import { useProject } from "@/components/project-context";
import { formatDate } from "@/lib/format";
import type { Decision } from "@/lib/types";

const FILTERS = ["all", "accepted", "proposed", "superseded"];

const selectCls =
  "h-9 w-full rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 text-[13px] text-neutral-200 outline-none transition-colors focus:border-white/30";

export default function DecisionsPage() {
  const { api } = useProject();
  const [decisions, setDecisions] = useState<Decision[] | null>(null);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: "",
    status: "accepted",
    decided_by: "Human",
    context: "",
    decision: "",
    consequences: "",
    alternatives: "",
    tags: "",
  });

  const load = useCallback(async () => {
    try {
      const j = await fetch(api("/decisions"), { cache: "no-store" }).then((r) => r.json());
      setDecisions(j.decisions || []);
    } catch {
      toast.error("Failed to load decisions");
      setDecisions([]);
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  async function createDecision() {
    if (!form.title.trim()) return toast.error("Give the decision a title");
    if (!form.decision.trim()) return toast.error("Describe what was decided");
    setSaving(true);
    try {
      const res = await fetch(api("/decisions"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean), actor: "Human" }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "create failed");
      toast.success(`Recorded ${j.decision?.id}`, {
        description: j.memory === "stored" ? "Synchronously retained in Hindsight — agents can recall it now" : "Saved locally; Hindsight sync pending",
      });
      setOpen(false);
      setForm({ title: "", status: "accepted", decided_by: "Human", context: "", decision: "", consequences: "", alternatives: "", tags: "" });
      load();
    } catch (e) {
      toast.error("Could not record decision: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  }

  const visible = (decisions || []).filter((d) => filter === "all" || d.status === filter);

  return (
    <div>
      <PageHeader
        eyebrow="Institutional memory"
        title="Decisions"
        subtitle="Architecture decision records that agents must respect. Every accepted decision is retained in Hindsight so no agent re-litigates what the team already settled."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="size-3.5" /> Record decision
          </Button>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => {
          const count = f === "all" ? decisions?.length ?? 0 : (decisions || []).filter((d) => d.status === f).length;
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

      {!decisions ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-48 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((d) => (
            <Card key={d.id} className="py-0">
              <CardContent className="p-5 sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="mono rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[10.5px] text-neutral-400">{d.id}</span>
                      <StatusBadge status={d.status} />
                      {d.tags.map((t) => (
                        <span key={t} className="rounded-full border border-white/[0.07] px-2 py-0.5 text-[10.5px] text-neutral-500">
                          #{t}
                        </span>
                      ))}
                    </div>
                    <h2 className="text-[16px] font-semibold leading-snug tracking-tight text-white">{d.title}</h2>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-[12px] text-neutral-500">
                    <AgentPill name={d.decided_by || "Team"} />
                    <span>{formatDate(d.decided_at)}</span>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.1em] text-neutral-500">Context</div>
                    <p className="text-[13px] leading-relaxed text-neutral-300">{d.context || "—"}</p>
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.1em] text-neutral-500">Decision</div>
                    <p className="text-[13px] leading-relaxed text-neutral-100">{d.decision || "—"}</p>
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.1em] text-neutral-500">Consequences</div>
                    <p className="text-[13px] leading-relaxed text-neutral-300">{d.consequences || "—"}</p>
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.1em] text-neutral-500">Alternatives considered</div>
                    <p className="text-[13px] leading-relaxed text-neutral-500">{d.alternatives || "—"}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
          {visible.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/[0.1] px-4 py-12 text-center text-[13px] text-neutral-500">No {filter} decisions.</div>
          )}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Record a decision</DialogTitle>
            <DialogDescription>
              Retained synchronously into Hindsight as <span className="mono">type:decision</span> so recall and reflect pick it up immediately.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-1">
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Title</Label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Use WAL mode for all SQLite connections" className="h-9" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Status</Label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={selectCls}>
                  {["accepted", "proposed", "superseded"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Decided by</Label>
                <select value={form.decided_by} onChange={(e) => setForm({ ...form, decided_by: e.target.value })} className={selectCls}>
                  {["Human", "Team", "Claude Code", "Codex", "OpenCode"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Tags</Label>
                <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="architecture, memory" className="h-9" />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Context</Label>
              <Textarea value={form.context} onChange={(e) => setForm({ ...form, context: e.target.value })} placeholder="What problem forced a decision?" className="min-h-[62px]" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-neutral-400">Decision</Label>
              <Textarea value={form.decision} onChange={(e) => setForm({ ...form, decision: e.target.value })} placeholder="What exactly did we choose?" className="min-h-[62px]" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Consequences</Label>
                <Textarea value={form.consequences} onChange={(e) => setForm({ ...form, consequences: e.target.value })} placeholder="Trade-offs, rules agents must follow" className="min-h-[62px]" />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Alternatives considered</Label>
                <Textarea value={form.alternatives} onChange={(e) => setForm({ ...form, alternatives: e.target.value })} placeholder="What did we reject and why?" className="min-h-[62px]" />
              </div>
            </div>
          </div>
          <DialogFooter className="border-white/[0.07] bg-transparent">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={createDecision} disabled={saving}>
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : null} {saving ? "Retaining in Hindsight…" : "Record decision"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
