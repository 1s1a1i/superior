"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  Bug,
  CheckCircle2,
  CircleAlert,
  Clock,
  GitPullRequest,
  LayoutDashboard,
  Plug,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Markdown } from "@/components/markdown";
import { AgentAvatar, AgentPill, PageHeader, PriorityBadge, StatusBadge } from "@/components/ui-kit";
import { timeAgo } from "@/lib/format";
import type { ActivityEvent, Component, Feature, Task } from "@/lib/types";

interface OverviewData {
  project: { name: string; tagline: string; description: string; bank_id: string; github_repo: string; repo_url: string };
  stats: {
    featuresShipped: number;
    featuresTotal: number;
    featuresAvgProgress: number;
    tasksDone: number;
    tasksTotal: number;
    tasksByStatus: Record<string, number>;
    errorsOpen: number;
    errorsInvestigating: number;
    errorsResolved: number;
    verifiedFixes: number;
    deadEnds: number;
    openIssues: number;
    openPRs: number;
    mergedPRs: number;
    memoryStored: number;
    memoryTotal: number;
  };
  focus: (Task & { feature_name?: string })[];
  openErrors: {
    id: string;
    title: string;
    status: string;
    severity: string;
    error_type: string;
    recurrence_count: number;
    attempts_count: number;
    dead_end_count: number;
    last_seen_at: string;
  }[];
  recentEvents: ActivityEvent[];
  components: Component[];
  features: Feature[];
  pages: { id: string; name: string; is_stale: boolean; last_refreshed_at: string | null; chars: number }[];
  agents: { name: string; actions: number; last_active: string }[];
  velocity: { day: string; label: string; done: number; memories: number; errors: number }[];
  github: { items: number; openIssues: number; openPRs: number; mergedPRs?: number; synced_at: string | null };
  hindsight: { ok: boolean; url: string; stats: Record<string, unknown> | null; bank: string };
}

interface PagesData {
  ok: boolean;
  pages: { id: string; name: string; content: string; is_stale: boolean; last_refreshed_at: string | null; is_page: boolean }[];
}

const chartConfig: ChartConfig = {
  memories: { label: "Memories captured", color: "var(--chart-1)" },
  done: { label: "Tasks completed", color: "var(--chart-2)" },
};

const COMPONENT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  memory: BrainCircuit,
  backend: Server,
  intelligence: Bug,
  interface: Plug,
  frontend: LayoutDashboard,
  integration: GitPullRequest,
};

const EVENT_META: Record<string, { icon: React.ComponentType<{ className?: string }>; cls: string }> = {
  agent: { icon: Sparkles, cls: "bg-indigo-500/15 text-indigo-300" },
  error: { icon: CircleAlert, cls: "bg-rose-500/15 text-rose-300" },
  fix: { icon: ShieldCheck, cls: "bg-emerald-500/15 text-emerald-300" },
  memory: { icon: BrainCircuit, cls: "bg-fuchsia-500/15 text-fuchsia-300" },
  decision: { icon: Workflow, cls: "bg-violet-500/15 text-violet-300" },
  task: { icon: CheckCircle2, cls: "bg-sky-500/15 text-sky-300" },
  feature: { icon: Activity, cls: "bg-teal-500/15 text-teal-300" },
  github: { icon: GitPullRequest, cls: "bg-zinc-500/15 text-zinc-300" },
  system: { icon: Server, cls: "bg-zinc-500/15 text-zinc-300" },
};

function KpiCard({
  label,
  icon: Icon,
  children,
  accent = "text-indigo-300",
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  accent?: string;
}) {
  return (
    <Card className="card-glow border-white/8 bg-card/80 py-0">
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
          <span className={`flex size-7 items-center justify-center rounded-lg bg-white/[0.05] ${accent}`}>
            <Icon className="size-3.5" />
          </span>
        </div>
        <div className="mt-2.5">{children}</div>
      </CardContent>
    </Card>
  );
}

export default function OverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [pages, setPages] = useState<PagesData | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [o, p] = await Promise.all([
        fetch("/api/overview", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/brain/pages", { cache: "no-store" }).then((r) => r.json()),
      ]);
      if (o.error) throw new Error(o.error);
      setData(o);
      setPages(p);
    } catch (e) {
      toast.error("Failed to load overview: " + (e instanceof Error ? e.message : String(e)));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function syncGithub() {
    setSyncing(true);
    try {
      const res = await fetch("/api/github/sync", { method: "POST" });
      const j = await res.json();
      if (j.ok) {
        toast.success(j.message || "GitHub synced");
        load();
      } else {
        toast.error(j.error || "GitHub sync failed");
      }
    } catch (e) {
      toast.error("GitHub sync failed: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSyncing(false);
    }
  }

  async function refreshPages() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/brain/pages/refresh", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const j = await res.json();
      if (j.refreshed?.length) toast.success(`Refreshing ${j.refreshed.length} page${j.refreshed.length > 1 ? "s" : ""} from memory…`);
      else toast.error("No pages to refresh — check Hindsight");
      setTimeout(load, 4000);
    } catch (e) {
      toast.error("Refresh failed: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setRefreshing(false);
    }
  }

  if (!data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-20 w-full" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Skeleton className="h-80 xl:col-span-2" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  const s = data.stats;
  const brief = pages?.pages?.find((p) => /project brief|brief|overview/i.test(p.name) && p.content) || pages?.pages?.find((p) => p.content);
  const taskTotal = Math.max(1, s.tasksTotal);
  const taskPct = Math.round((s.tasksDone / taskTotal) * 100);

  return (
    <div>
      <PageHeader
        eyebrow="Project intelligence · live"
        title="Superior"
        subtitle={`${data.project.tagline} Every agent reads from and writes to one Hindsight-powered brain — architecture, tasks, decisions, errors and verified fixes stay in sync.`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={syncGithub} disabled={syncing} className="h-8 border-white/10 bg-white/[0.03]">
              <RefreshCw className={`size-3.5 ${syncing ? "animate-spin" : ""}`} /> {syncing ? "Syncing…" : "Sync GitHub"}
            </Button>
            <Button size="sm" nativeButton={false} render={<Link href="/brain" />} className="h-8 bg-indigo-500 text-white hover:bg-indigo-400">
              <Sparkles className="size-3.5" /> Ask the Brain
            </Button>
          </>
        }
      />

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Features shipped" icon={CheckCircle2} accent="text-emerald-300">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[28px] font-semibold leading-none tracking-tight text-white">{s.featuresShipped}</span>
            <span className="text-[13px] text-muted-foreground">/ {s.featuresTotal} features</span>
          </div>
          <Progress value={s.featuresAvgProgress} className="mt-3 h-1.5" />
          <div className="mt-2 text-[11.5px] text-muted-foreground">
            {s.featuresAvgProgress}% average completion · {data.features.filter((f) => f.status === "in_progress").length} in progress
          </div>
        </KpiCard>

        <KpiCard label="Tasks complete" icon={Activity} accent="text-sky-300">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[28px] font-semibold leading-none tracking-tight text-white">{s.tasksDone}</span>
            <span className="text-[13px] text-muted-foreground">/ {s.tasksTotal} tasks</span>
          </div>
          <Progress value={taskPct} className="mt-3 h-1.5" />
          <div className="mt-2 flex items-center gap-2.5 text-[11.5px] text-muted-foreground">
            <span className="text-amber-300">{s.tasksByStatus.in_progress || 0} in progress</span>
            <span className="text-violet-300">{s.tasksByStatus.review || 0} in review</span>
            <span>{s.tasksByStatus.todo || 0} todo</span>
          </div>
        </KpiCard>

        <KpiCard label="Error intelligence" icon={ShieldCheck} accent="text-emerald-300">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[28px] font-semibold leading-none tracking-tight text-white">{s.verifiedFixes}</span>
            <span className="text-[13px] text-muted-foreground">verified fixes</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
            <Badge variant="outline" className="h-5 border-rose-500/25 bg-rose-500/10 px-1.5 text-[10.5px] text-rose-300">{s.errorsOpen} open</Badge>
            <Badge variant="outline" className="h-5 border-amber-500/25 bg-amber-500/10 px-1.5 text-[10.5px] text-amber-300">{s.errorsInvestigating} investigating</Badge>
            <Badge variant="outline" className="h-5 border-emerald-500/25 bg-emerald-500/10 px-1.5 text-[10.5px] text-emerald-300">{s.errorsResolved} resolved</Badge>
          </div>
          <div className="mt-2 text-[11.5px] text-muted-foreground">{s.deadEnds} dead ends remembered — agents skip them</div>
        </KpiCard>

        <KpiCard label="Hindsight memory" icon={BrainCircuit} accent="text-fuchsia-300">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[28px] font-semibold leading-none tracking-tight text-white">{Math.max(s.memoryStored, Number(data.hindsight.stats?.total_nodes || 0))}</span>
            <span className="text-[13px] text-muted-foreground">memories in {data.hindsight.bank}</span>
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11.5px]">
            <span className={`inline-flex items-center gap-1.5 ${data.hindsight.ok ? "text-emerald-300" : "text-rose-300"}`}>
              <span className={`size-1.5 rounded-full ${data.hindsight.ok ? "bg-emerald-400" : "bg-rose-400"}`} />
              {data.hindsight.ok ? "Hindsight online" : "Hindsight offline"}
            </span>
            <span className="text-muted-foreground">· {data.pages.length} living pages</span>
          </div>
          <div className="mt-2 text-[11.5px] text-muted-foreground">{s.memoryStored} of {s.memoryTotal} project writes mirrored</div>
        </KpiCard>
      </div>

      {/* Brief + focus */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="card-glow border-white/8 bg-card/80 xl:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <div>
              <div className="mb-1 flex items-center gap-2">
                <Badge variant="outline" className="h-5 border-fuchsia-500/25 bg-fuchsia-500/10 px-1.5 text-[10px] uppercase tracking-wider text-fuchsia-300">
                  Living page · Hindsight
                </Badge>
                {(brief?.last_refreshed_at || brief) && <span className="text-[11px] text-muted-foreground">refreshed {timeAgo(brief?.last_refreshed_at)}</span>}
              </div>
              <CardTitle className="text-[15px] text-white">{brief?.name || "Project Brief"}</CardTitle>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="ghost" size="sm" onClick={refreshPages} disabled={refreshing} className="h-7 px-2 text-[11.5px] text-muted-foreground hover:text-foreground">
                <RefreshCw className={`size-3 ${refreshing ? "animate-spin" : ""}`} /> Refresh
              </Button>
              <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/brain" />} className="h-7 px-2 text-[11.5px] text-indigo-300 hover:text-indigo-200">
                Open Brain <ArrowUpRight className="size-3" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="max-h-[330px] overflow-y-auto pr-4 scroll-thin">
            {brief ? (
              <Markdown>{brief.content}</Markdown>
            ) : (
              <div className="flex flex-col items-start gap-2 py-6 text-[13px] text-muted-foreground">
                <span className="inline-flex items-center gap-2 text-indigo-300">
                  <Sparkles className="size-4" /> {data.hindsight.ok ? "Hindsight is synthesising the Project Brief from memory…" : "Hindsight is offline — start the memory engine on :8888."}
                </span>
                <span className="text-[12px] leading-relaxed">
                  Living pages are written by Hindsight from consolidated observations (architecture, decisions, error playbooks) and rewritten automatically as the project learns.
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-white/8 bg-card/80">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-[14px] text-white">Current focus</CardTitle>
              <Link href="/work" className="text-[11.5px] text-indigo-300 hover:text-indigo-200">
                Work board →
              </Link>
            </div>
            <div className="text-[11.5px] text-muted-foreground">What the agents are moving right now</div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.focus.length === 0 && <div className="py-6 text-center text-[12.5px] text-muted-foreground">Nothing in flight — pick something from the backlog.</div>}
            {data.focus.slice(0, 5).map((t) => (
              <div key={t.id} className="rounded-lg border border-white/7 bg-white/[0.025] p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="mb-0.5 flex items-center gap-1.5">
                      <span className="mono text-[10.5px] text-muted-foreground">{t.id}</span>
                      <PriorityBadge priority={t.priority} />
                    </div>
                    <div className="text-[12.5px] font-medium leading-snug text-foreground">{t.title}</div>
                  </div>
                  <StatusBadge status={t.status} />
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <AgentPill name={t.assignee || "Unassigned"} />
                  <span className="truncate text-[10.5px] text-muted-foreground">{t.feature_name || ""}</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Momentum + errors/agents */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="border-white/8 bg-card/80 xl:col-span-2">
          <CardHeader className="pb-1">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-[14px] text-white">Momentum</CardTitle>
                <div className="mt-0.5 text-[11.5px] text-muted-foreground">Knowledge captured into Hindsight vs. tasks completed — last 7 days</div>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm bg-[var(--chart-1)]" /> Memories</span>
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm bg-[var(--chart-2)]" /> Tasks done</span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-2">
            <ChartContainer config={chartConfig} className="h-[210px] w-full">
              <BarChart data={data.velocity} barGap={4}>
                <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
                <YAxis tickLine={false} axisLine={false} width={24} fontSize={11} allowDecimals={false} />
                <ChartTooltip cursor={{ fill: "rgba(255,255,255,0.04)" }} content={<ChartTooltipContent />} />
                <Bar dataKey="memories" fill="var(--color-memories)" radius={[5, 5, 0, 0]} maxBarSize={26} />
                <Bar dataKey="done" fill="var(--color-done)" radius={[5, 5, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card className="border-white/8 bg-card/80">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-[14px] text-white">Open error cases</CardTitle>
                <Link href="/errors" className="text-[11.5px] text-indigo-300 hover:text-indigo-200">
                  All cases →
                </Link>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.openErrors.length === 0 && <div className="py-4 text-center text-[12.5px] text-muted-foreground">No open errors — brain is clean.</div>}
              {data.openErrors.slice(0, 3).map((e) => (
                <Link key={e.id} href={`/errors/${e.id}`} className="block rounded-lg border border-white/7 bg-white/[0.025] p-2.5 transition-colors hover:border-white/15 hover:bg-white/[0.045]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="mono text-[10.5px] text-muted-foreground">{e.id}</span>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={e.severity} />
                      <StatusBadge status={e.status} />
                    </div>
                  </div>
                  <div className="mt-1 line-clamp-2 text-[12.5px] font-medium leading-snug text-foreground">{e.title}</div>
                  <div className="mt-1.5 text-[11px] text-muted-foreground">
                    {e.attempts_count} attempt{e.attempts_count === 1 ? "" : "s"} · {e.dead_end_count} dead end{e.dead_end_count === 1 ? "" : "s"} · recurred ×{e.recurrence_count}
                  </div>
                </Link>
              ))}
            </CardContent>
          </Card>

          <Card className="border-white/8 bg-card/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-[14px] text-white">Agents in sync</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.agents.slice(0, 5).map((a) => (
                <div key={a.name} className="flex items-center justify-between rounded-lg px-1 py-1">
                  <AgentPill name={a.name} />
                  <div className="text-right">
                    <div className="text-[11.5px] text-foreground/90">{a.actions} actions</div>
                    <div className="text-[10.5px] text-muted-foreground">active {timeAgo(a.last_active)}</div>
                  </div>
                </div>
              ))}
              <Link href="/agents" className="mt-1 flex items-center justify-center gap-1 rounded-lg border border-dashed border-white/10 py-2 text-[11.5px] text-muted-foreground transition-colors hover:border-white/20 hover:text-foreground">
                Connect another agent <ArrowRight className="size-3" />
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Architecture */}
      <div className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight text-white">Architecture at a glance</h2>
            <p className="text-[12px] text-muted-foreground">The components agents are told about the moment they connect.</p>
          </div>
          <Badge variant="outline" className="h-5 border-white/10 px-2 text-[10.5px] text-muted-foreground">{data.components.length} components</Badge>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.components.map((c) => {
            const Icon = COMPONENT_ICONS[c.kind] || Server;
            return (
              <Card key={c.id} className="border-white/8 bg-card/70 py-0">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-8 items-center justify-center rounded-lg bg-indigo-500/12 text-indigo-300">
                        <Icon className="size-4" />
                      </span>
                      <div>
                        <div className="text-[13px] font-semibold text-foreground">{c.name}</div>
                        <div className="mono text-[10px] uppercase tracking-wider text-muted-foreground">{c.id} · {c.kind}</div>
                      </div>
                    </div>
                    <span className={`mt-1 inline-flex items-center gap-1 text-[10.5px] ${c.status === "running" ? "text-emerald-300" : "text-sky-300"}`}>
                      <span className={`size-1.5 rounded-full ${c.status === "running" ? "bg-emerald-400" : "bg-sky-400"}`} /> {c.status}
                    </span>
                  </div>
                  <p className="mt-2.5 text-[12px] leading-relaxed text-muted-foreground">{c.description}</p>
                  <div className="mono mt-2.5 rounded-md bg-white/[0.03] px-2 py-1.5 text-[10.5px] leading-relaxed text-foreground/70">{c.tech}</div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Activity */}
      <div className="mt-6">
        <Card className="border-white/8 bg-card/80">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-[14px] text-white">Recent activity</CardTitle>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Clock className="size-3" /> live from the event log
              </span>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-x-8 gap-y-0 md:grid-cols-2">
            {data.recentEvents.map((ev) => {
              const meta = EVENT_META[ev.kind] || EVENT_META.system;
              const Icon = meta.icon;
              return (
                <div key={ev.id} className="flex items-start gap-3 border-b border-white/[0.05] py-2.5 last:border-0">
                  <span className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg ${meta.cls}`}>
                    <Icon className="size-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[12.5px] font-medium text-foreground">{ev.title}</span>
                      <span className="shrink-0 text-[10.5px] text-muted-foreground">{timeAgo(ev.created_at)}</span>
                    </div>
                    <div className="truncate text-[11.5px] text-muted-foreground">{ev.detail}</div>
                  </div>
                  <div className="mt-0.5 shrink-0">
                    <AgentAvatar name={ev.actor || "System"} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
