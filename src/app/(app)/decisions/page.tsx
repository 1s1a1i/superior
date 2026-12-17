"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { BookMarked, Loader2, Plus, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AgentPill, PageHeader, StatusBadge } from "@/components/ui-kit";
import { formatDate } from "@/lib/format";
import type { Decision } from "@/lib/types";

const FILTERS = ["all", "accepted", "proposed", "superseded"];

export default function DecisionsPage() {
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
      const j = await fetch("/api/decisions", { cache: "no-store" }).then((r) => r.json());
      setDecisions(j.decisions || []);
    } catch {
      toast.error("Failed to load decisions");
      setDecisions([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createDecision() {
    if (!form.title.trim()) return toast.error("Give the decision a title");
    if (!form.decision.trim()) return toast.error("Describe what was decided");
    setSaving(true);
    try {
      const res = await fetch("/api/decisions", {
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
          <Button size="sm" onClick={() => setOpen(true)} className="h-8 bg-indigo-500 text-white hover:bg-indigo-400">
            <Plus className="size-3.5" /> Record decision
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => {
          const count = f === "all" ? decisions?.length ?? 0 : (decisions || []).filter((d) => d.status === f).length;
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] capitalize transition-colors ${
                filter === f ? "border-indigo-400/40 bg-indigo-500/15 text-indigo-200" : "border-white/10 bg-white/[0.02] text-muted-foreground hover:text-foreground"
              }`}
            >
              {f} <span className="text-[10.5px] opacity-70">{count}</span>
            </button>
          );
        })}
      </div>

      {!decisions ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((d) => {
            const accent = d.status === "accepted" ? "before:bg-emerald-400/70" : d.status === "proposed" ? "before:bg-amber-400/70" : "before:bg-zinc-500/60";
            return (
              <Card key={d.id} className={`relative overflow-hidden border-white/8 bg-card/80 py-0 before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:content-[''] ${accent}`}>
                <CardContent className="p-5 pl-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="mb-1.5 flex flex-wrap items-center gap-2">
                        <span className="mono rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[10.5px] text-muted-foreground">{d.id}</span>
                        <StatusBadge status={d.status} />
                        {d.tags.map((t) => (
                          <span key={t} className="rounded-full border border-white/8 px-2 py-0.5 text-[10px] text-muted-foreground">
                            #{t}
                          </span>
                        ))}
                      </div>
                      <h2 className="text-[16px] font-semibold leading-snug tracking-tight text-white">{d.title}</h2>
                    </div>
                    <div className="flex items-center gap-3 text-[11.5px] text-muted-foreground">
                      <AgentPill name={d.decided_by || "Team"} />
                      <span>{formatDate(d.decided_at)}</span>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2">
                    <div>
                      <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
                        <Scale className="size-3" /> Context
                      </div>
                      <p className="text-[12.5px] leading-relaxed text-foreground/85">{d.context || "—"}</p>
                    </div>
                    <div>
                      <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-indigo-300/80">
                        <BookMarked className="size-3" /> Decision
                      </div>
                      <p className="text-[12.5px] leading-relaxed text-foreground/95">{d.decision || "—"}</p>
                    </div>
                    <div>
                      <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">Consequences</div>
                      <p className="text-[12.5px] leading-relaxed text-foreground/85">{d.consequences || "—"}</p>
                    </div>
                    <div>
                      <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">Alternatives considered</div>
                      <p className="text-[12.5px] leading-relaxed text-muted-foreground">{d.alternatives || "—"}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {visible.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-[12.5px] text-muted-foreground">No {filter} decisions.</div>
          )}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-white/10 bg-card sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle className="text-white">Record a decision</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Retained synchronously into Hindsight as <span className="mono">type:decision</span> so recall and reflect pick it up immediately.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3.5 py-1">
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-muted-foreground">Title</Label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Use WAL mode for all SQLite connections" className="border-white/10 bg-white/[0.03]" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-muted-foreground">Status</Label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="h-8 rounded-lg border border-white/10 bg-white/[0.03] px-2 text-[12.5px] outline-none">
                  {["accepted", "proposed", "superseded"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-muted-foreground">Decided by</Label>
                <select value={form.decided_by} onChange={(e) => setForm({ ...form, decided_by: e.target.value })} className="h-8 rounded-lg border border-white/10 bg-white/[0.03] px-2 text-[12.5px] outline-none">
                  {["Human", "Team", "Claude Code", "Codex", "OpenCode"].map((s) => (
                    <option key={s} value={s} className="bg-zinc-900">{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-muted-foreground">Tags</Label>
                <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="architecture, memory" className="border-white/10 bg-white/[0.03]" />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-muted-foreground">Context</Label>
              <Textarea value={form.context} onChange={(e) => setForm({ ...form, context: e.target.value })} placeholder="What problem forced a decision?" className="min-h-[62px] border-white/10 bg-white/[0.03]" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px] text-muted-foreground">Decision</Label>
              <Textarea value={form.decision} onChange={(e) => setForm({ ...form, decision: e.target.value })} placeholder="What exactly did we choose?" className="min-h-[62px] border-white/10 bg-white/[0.03]" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-muted-foreground">Consequences</Label>
                <Textarea value={form.consequences} onChange={(e) => setForm({ ...form, consequences: e.target.value })} placeholder="Trade-offs, rules agents must follow" className="min-h-[62px] border-white/10 bg-white/[0.03]" />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-muted-foreground">Alternatives considered</Label>
                <Textarea value={form.alternatives} onChange={(e) => setForm({ ...form, alternatives: e.target.value })} placeholder="What did we reject and why?" className="min-h-[62px] border-white/10 bg-white/[0.03]" />
              </div>
            </div>
          </div>
          <DialogFooter className="border-white/8 bg-transparent">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={createDecision} disabled={saving} className="bg-indigo-500 text-white hover:bg-indigo-400">
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : null} {saving ? "Retaining in Hindsight…" : "Record decision"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
