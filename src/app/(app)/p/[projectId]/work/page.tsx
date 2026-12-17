"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AgentPill, PageHeader, PriorityBadge } from "@/components/ui-kit";
import { useProject } from "@/components/project-context";
import { timeAgo } from "@/lib/format";
import type { Feature, Task } from "@/lib/types";

const COLUMNS: { key: string; label: string; dot: string; hint: string }[] = [
  { key: "backlog", label: "Backlog", dot: "bg-neutral-500", hint: "Ideas parked for later" },
  { key: "todo", label: "Todo", dot: "bg-sky-400", hint: "Ready to pick up" },
  { key: "in_progress", label: "In Progress", dot: "bg-amber-400", hint: "An agent is on it" },
  { key: "review", label: "Review", dot: "bg-violet-400", hint: "Waiting for a human" },
  { key: "done", label: "Done", dot: "bg-emerald-400", hint: "Merged and remembered" },
];

const NEXT: Record<string, string> = { backlog: "todo", todo: "in_progress", in_progress: "review", review: "done" };
const PREV: Record<string, string> = { todo: "backlog", in_progress: "todo", review: "in_progress", done: "review" };

const ASSIGNEES = ["Unassigned", "Claude Code", "Codex", "OpenCode", "Human"];
const FEATURE_STATUSES = ["planned", "in_progress", "beta", "shipped"];

const selectCls =
  "h-9 w-full rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 text-[13px] text-neutral-200 outline-none transition-colors focus:border-white/30";

export default function WorkPage() {
  const { api } = useProject();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [features, setFeatures] = useState<Feature[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [form, setForm] = useState({ title: "", description: "", feature_id: "", priority: "P1", assignee: "Unassigned", status: "todo", labels: "" });

  const load = useCallback(async () => {
    try {
      const j = await fetch(api("/tasks"), { cache: "no-store" }).then((r) => r.json());
      setTasks(j.tasks || []);
      setFeatures(j.features || []);
    } catch {
      toast.error("Failed to load work board");
      setTasks([]);
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  async function moveTask(t: Task, to: string) {
    setBusyId(t.id);
    setTasks((cur) => (cur ? cur.map((x) => (x.id === t.id ? { ...x, status: to as Task["status"] } : x)) : cur));
    try {
      const res = await fetch(api(`/tasks/${t.id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: to, actor: t.assignee && t.assignee !== "Unassigned" ? t.assignee : "Human" }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "update failed");
      toast.success(`${t.id} → ${to.replace("_", " ")}`, { description: "Status retained into Hindsight memory" });
      load();
    } catch (e) {
      toast.error("Could not move task: " + (e instanceof Error ? e.message : String(e)));
      load();
    } finally {
      setBusyId("");
    }
  }

  async function createTask() {
    if (!form.title.trim()) return toast.error("Give the task a title");
    setSaving(true);
    try {
      const res = await fetch(api("/tasks"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          labels: form.labels.split(",").map((l) => l.trim()).filter(Boolean),
          actor: "Human",
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "create failed");
      toast.success(`Created ${j.task?.id}`, { description: form.title });
      setOpen(false);
      setForm({ title: "", description: "", feature_id: "", priority: "P1", assignee: "Unassigned", status: "todo", labels: "" });
      load();
    } catch (e) {
      toast.error("Could not create task: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  }

  async function updateFeature(f: Feature, patch: Partial<Feature>) {
    setFeatures((cur) => cur.map((x) => (x.id === f.id ? { ...x, ...patch } : x)));
    try {
      const res = await fetch(api(`/features/${f.id}`), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...patch, actor: f.owner || "Human" }) });
      if (!res.ok) throw new Error("update failed");
      toast.success(`${f.id} updated`, { description: "Mirrored into Hindsight memory" });
      load();
    } catch (e) {
      toast.error("Could not update feature: " + (e instanceof Error ? e.message : String(e)));
      load();
    }
  }

  const featMap = new Map(features.map((f) => [f.id, f.name]));

  return (
    <div>
      <PageHeader
        eyebrow="Execution"
        title="Work"
        subtitle="Features and tasks are first-class project context. Every change is retained into Hindsight so the next agent knows what shipped, what is in flight and what is waiting for review."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="size-3.5" /> New task
          </Button>
        }
      />

      {/* Features */}
      <div className="mb-9">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold tracking-tight text-white">Features</h2>
            <p className="mt-0.5 text-[12.5px] text-neutral-500">What Superior can do today — status drives the Project Brief and Pages.</p>
          </div>
          <span className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[11px] text-neutral-400">
            {features.filter((f) => f.status === "shipped").length} shipped · {features.filter((f) => f.status === "in_progress").length} in progress · {features.filter((f) => f.status === "planned").length} planned
          </span>
        </div>
        {!tasks ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 min-[1400px]:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-36 rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 min-[1400px]:grid-cols-3">
            {features.map((f) => (
              <Card key={f.id} className="py-0 transition-colors hover:border-white/[0.16]">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="mono text-[11px] text-neutral-500">{f.id}</span>
                      <PriorityBadge priority={f.priority} />
                    </div>
                    <select
                      value={f.status}
                      onChange={(e) => updateFeature(f, { status: e.target.value as Feature["status"], progress: e.target.value === "shipped" ? 100 : f.progress })}
                      className="h-6 shrink-0 cursor-pointer rounded-full border border-white/[0.1] bg-white/[0.04] px-2 text-[11px] font-medium capitalize text-neutral-300 outline-none transition-colors hover:border-white/25"
                    >
                      {FEATURE_STATUSES.map((s) => (
                        <option key={s} value={s} className="bg-zinc-900 text-zinc-100">
                          {s.replace("_", " ")}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="mt-2 text-[13.5px] font-semibold leading-snug text-neutral-100">{f.name}</div>
                  <p className="mt-1.5 line-clamp-2 text-[12px] leading-relaxed text-neutral-400">{f.description}</p>
                  <div className="mt-3 flex items-center gap-2.5">
                    <Progress value={f.progress} className="h-1.5 flex-1" />
                    <span className="mono w-8 text-right text-[11px] text-neutral-500">{f.progress}%</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <AgentPill name={f.owner || "Unassigned"} />
                    <span className="text-[11px] text-neutral-500">updated {timeAgo(f.updated_at)}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Kanban */}
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-semibold tracking-tight text-white">Task board</h2>
          <p className="mt-0.5 text-[12.5px] text-neutral-500">Move a card with the arrows — the change is logged and retold to Hindsight.</p>
        </div>
        <span className="hidden text-[12px] text-neutral-500 md:block">Agent-completed work lands in Review for a human</span>
      </div>

      {!tasks ? (
        <div className="flex gap-3 overflow-hidden">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-72 min-w-[260px] flex-1 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="scroll-thin -mx-1 flex gap-3 overflow-x-auto px-1 pb-3">
          {COLUMNS.map((col) => {
            const items = tasks.filter((t) => t.status === col.key);
            return (
              <div key={col.key} className="flex min-h-[260px] w-[272px] shrink-0 flex-col rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5 sm:w-auto sm:min-w-[264px] sm:flex-1">
                <div className="mb-1 flex items-center justify-between px-1.5 pt-1">
                  <div className="flex items-center gap-2">
                    <span className={`size-1.5 rounded-full ${col.dot}`} />
                    <span className="text-[12.5px] font-semibold text-neutral-100">{col.label}</span>
                    <span className="rounded-full bg-white/[0.06] px-1.5 text-[10.5px] text-neutral-400">{items.length}</span>
                  </div>
                </div>
                <div className="mb-2.5 px-1.5 text-[11px] text-neutral-600">{col.hint}</div>
                <div className="flex flex-1 flex-col gap-2">
                  {items.map((t) => (
                    <div
                      key={t.id}
                      className={`rounded-xl border border-white/[0.07] bg-[#2a2a2a] p-3 transition-all hover:border-white/[0.15] ${busyId === t.id ? "opacity-60" : ""}`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-1">
                        <span className="mono text-[10.5px] text-neutral-500">{t.id}</span>
                        <PriorityBadge priority={t.priority} />
                      </div>
                      <div className="text-[12.5px] font-medium leading-snug text-neutral-100">{t.title}</div>
                      {t.description && <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-neutral-500">{t.description}</p>}
                      {t.labels.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {t.labels.slice(0, 3).map((l) => (
                            <span key={l} className="rounded-md border border-white/[0.06] px-1.5 py-0.5 text-[10px] text-neutral-500">
                              {l}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="mt-3 flex items-center justify-between gap-1 border-t border-white/[0.06] pt-2.5">
                        <AgentPill name={t.assignee || "Unassigned"} />
                        <div className="flex items-center gap-0.5">
                          {PREV[t.status] && (
                            <button
                              onClick={() => moveTask(t, PREV[t.status])}
                              disabled={busyId === t.id}
                              title={`Move back to ${PREV[t.status].replace("_", " ")}`}
                              className="flex size-6 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-white/[0.08] hover:text-neutral-100"
                            >
                              <ArrowLeft className="size-3" />
                            </button>
                          )}
                          {NEXT[t.status] ? (
                            <button
                              onClick={() => moveTask(t, NEXT[t.status])}
                              disabled={busyId === t.id}
                              title={`Move to ${NEXT[t.status].replace("_", " ")}`}
                              className="flex size-6 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/[0.08] hover:text-white"
                            >
                              <ArrowRight className="size-3.5" />
                            </button>
                          ) : (
                            <span className="flex size-6 items-center justify-center text-neutral-500">
                              <Check className="size-3.5" />
                            </span>
                          )}
                        </div>
                      </div>
                      {t.feature_id && <div className="mt-1.5 truncate text-[10.5px] text-neutral-600">{featMap.get(t.feature_id) || t.feature_id}</div>}
                    </div>
                  ))}
                  {items.length === 0 && (
                    <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-white/[0.07] py-8 text-[11.5px] text-neutral-600">
                      Nothing here
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* New task dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>New task</DialogTitle>
            <DialogDescription>
              Created tasks are logged as project events and retained into Hindsight with <span className="mono">type:task</span>.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-1">
            <div className="grid gap-1.5">
              <Label htmlFor="t-title" className="text-[12px] text-neutral-400">Title</Label>
              <Input id="t-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Add Hindsight recall to pull request review" className="h-9" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="t-desc" className="text-[12px] text-neutral-400">Description</Label>
              <Textarea id="t-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What needs to happen, and how will we know it worked?" className="min-h-[76px]" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Feature</Label>
                <select value={form.feature_id} onChange={(e) => setForm({ ...form, feature_id: e.target.value })} className={selectCls}>
                  <option value="" className="bg-zinc-900">None</option>
                  {features.map((f) => (
                    <option key={f.id} value={f.id} className="bg-zinc-900">{f.id} · {f.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Assignee</Label>
                <select value={form.assignee} onChange={(e) => setForm({ ...form, assignee: e.target.value })} className={selectCls}>
                  {ASSIGNEES.map((a) => (
                    <option key={a} value={a} className="bg-zinc-900">{a}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Priority</Label>
                <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className={selectCls}>
                  {["P0", "P1", "P2"].map((p) => (
                    <option key={p} value={p} className="bg-zinc-900">{p}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px] text-neutral-400">Initial status</Label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={selectCls}>
                  {COLUMNS.map((c) => (
                    <option key={c.key} value={c.key} className="bg-zinc-900">{c.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="t-labels" className="text-[12px] text-neutral-400">Labels (comma separated)</Label>
              <Input id="t-labels" value={form.labels} onChange={(e) => setForm({ ...form, labels: e.target.value })} placeholder="mcp, memory" className="h-9" />
            </div>
          </div>
          <DialogFooter className="border-white/[0.07] bg-transparent">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={createTask} disabled={saving}>
              {saving ? "Creating…" : "Create task"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
