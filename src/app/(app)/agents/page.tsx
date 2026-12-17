"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ArrowRight,
  BrainCircuit,
  Check,
  Copy,
  ExternalLink,
  GitBranch,
  Plug,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Workflow,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AgentAvatar, AgentPill, PageHeader } from "@/components/ui-kit";
import { timeAgo } from "@/lib/format";

const PATH = "C:/Users/VISHRUTH/supmcp/mcp/server.mjs";

const SNIPPETS: Record<string, { label: string; file: string; code: string; note: string }> = {
  claude: {
    label: "Claude Code",
    file: "one command",
    code: `claude mcp add superior \\
  -e SUPERIOR_API_URL=http://localhost:3000 \\
  -e SUPERIOR_AGENT_NAME=claude-code \\
  -- node ${PATH}`,
    note: "Adds Superior at user scope. Verify with `claude mcp list`, then ask Claude Code: “Use Superior to get project context before we start.”",
  },
  codex: {
    label: "Codex CLI",
    file: "~/.codex/config.toml",
    code: `[mcp_servers.superior]
command = "node"
args = ["${PATH}"]
env = { SUPERIOR_API_URL = "http://localhost:3000", SUPERIOR_AGENT_NAME = "codex" }
startup_timeout_sec = 20
tool_timeout_sec = 120`,
    note: "Codex reads TOML under [mcp_servers.<name>] — a Claude-style mcpServers JSON block is silently ignored (that was error E-103).",
  },
  opencode: {
    label: "OpenCode",
    file: "opencode.json",
    code: `{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "superior": {
      "type": "local",
      "command": ["node", "${PATH}"],
      "enabled": true,
      "environment": {
        "SUPERIOR_API_URL": "http://localhost:3000",
        "SUPERIOR_AGENT_NAME": "opencode"
      }
    }
  }
}`,
    note: "Project-level or global opencode.json. Restart OpenCode after adding the server.",
  },
};

const TOOLS: { name: string; desc: string; tag: string }[] = [
  { name: "get_project_context", desc: "The briefing an agent gets first: current state, focus tasks, decisions, open errors, recent activity and a Hindsight synthesis.", tag: "read" },
  { name: "recall_memory", desc: "Search raw Hindsight memory (world facts, experiences, consolidated observations) with tag scopes.", tag: "read" },
  { name: "ask_brain", desc: "Hindsight reflect — reasoned answer across all project memory and living Pages.", tag: "read" },
  { name: "remember", desc: "Retain a fact, convention or lesson into the project's Hindsight bank, tagged and scoped to this project.", tag: "write" },
  { name: "search_errors", desc: "Find error case files by symptom, fingerprint or keyword; returns dead ends and verified fixes.", tag: "error-intel" },
  { name: "report_error", desc: "Log a failure. Fingerprints & dedupes; when the case is known it immediately returns the dead ends and the verified fix.", tag: "error-intel" },
  { name: "add_debug_attempt", desc: "Record what was tried — failed approaches become dead ends the next agent is warned about.", tag: "error-intel" },
  { name: "verify_fix", desc: "Resolve a case with a verified fix and evidence. Sync-retains into Hindsight and refreshes failure Pages.", tag: "error-intel" },
  { name: "create_task", desc: "Create a task on the work board (assignee, priority, labels, feature).", tag: "work" },
  { name: "update_task", desc: "Move a task between backlog, todo, in progress, review and done; reassign or reprioritise.", tag: "work" },
  { name: "add_feature", desc: "Register a feature or update its status and progress.", tag: "work" },
  { name: "add_decision", desc: "Record an architecture decision (ADR) — retained synchronously into Hindsight so recall sees it immediately.", tag: "write" },
  { name: "log_progress", desc: "Append a progress log entry to the project timeline and memory stream.", tag: "write" },
];

const TAG_COLORS: Record<string, string> = {
  read: "border-sky-500/25 bg-sky-500/10 text-sky-300",
  write: "border-fuchsia-500/25 bg-fuchsia-500/10 text-fuchsia-300",
  "error-intel": "border-rose-500/25 bg-rose-500/10 text-rose-300",
  work: "border-amber-500/25 bg-amber-500/10 text-amber-300",
};

interface EventRow {
  id: number;
  kind: string;
  actor: string;
  title: string;
  detail: string;
  created_at: string;
}

export default function AgentsPage() {
  const [copied, setCopied] = useState("");
  const [events, setEvents] = useState<EventRow[] | null>(null);

  const load = useCallback(async () => {
    try {
      const j = await fetch("/api/activity?limit=150", { cache: "no-store" }).then((r) => r.json());
      setEvents(j.events || []);
    } catch {
      setEvents([]);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      toast.success("Copied to clipboard");
      setTimeout(() => setCopied(""), 1800);
    } catch {
      toast.error("Copy failed — select the text manually");
    }
  }

  const list = events || [];
  const agentEvents = list.filter((e) => !["memory", "system", "github"].includes(e.kind));
  const agentStats = new Map<string, { actions: number; last: string }>();
  for (const e of agentEvents) {
    if (!e.actor || ["Hindsight", "System", "Superior", "GitHub Sync"].includes(e.actor)) continue;
    const cur = agentStats.get(e.actor) || { actions: 0, last: e.created_at };
    cur.actions += 1;
    if (e.created_at > cur.last) cur.last = e.created_at;
    agentStats.set(e.actor, cur);
  }

  return (
    <div>
      <PageHeader
        eyebrow="Connect · recall · contribute"
        title="Any agent. One brain."
        subtitle="Superior exposes its project brain through an MCP server. Claude Code, Codex, OpenCode or any MCP client gets the same context on connect, and every write flows back into Hindsight for the next agent."
        actions={
          <>
            <Button variant="outline" size="sm" nativeButton={false} render={<a href="http://localhost:9999" target="_blank" rel="noreferrer" />} className="h-8 border-white/10 bg-white/[0.03]">
              <ExternalLink className="size-3.5" /> Hindsight Explorer
            </Button>
            <Button variant="outline" size="sm" onClick={load} className="h-8 border-white/10 bg-white/[0.03]">
              <RefreshCw className="size-3.5" /> Refresh activity
            </Button>
          </>
        }
      />

      {/* Flow */}
      <div className="mb-5 grid grid-cols-1 gap-3 lg:grid-cols-3">
        {[
          {
            n: "01",
            icon: Sparkles,
            title: "Recall before working",
            text: "A new session calls get_project_context and recall_memory. It learns what shipped, what is in flight, which decisions are settled and which dead ends not to retry.",
            tint: "text-indigo-300 bg-indigo-500/12",
          },
          {
            n: "02",
            icon: Workflow,
            title: "Work & record attempts",
            text: "While working it reports errors (fingerprinted & deduped), records each debugging attempt, and moves tasks. Failures are kept as dead ends on purpose.",
            tint: "text-amber-300 bg-amber-500/12",
          },
          {
            n: "03",
            icon: ShieldCheck,
            title: "Verify & teach the brain",
            text: "Only verify_fix with evidence marks a case resolved. Superior sync-retains the case into Hindsight and refreshes the Known Failure Patterns page for every future agent.",
            tint: "text-emerald-300 bg-emerald-500/12",
          },
        ].map((s, i) => (
          <Card key={s.n} className="relative border-white/8 bg-card/75 py-0">
            <CardContent className="p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className={`flex size-8 items-center justify-center rounded-lg ${s.tint}`}>
                  <s.icon className="size-4" />
                </span>
                <span className="mono text-[10.5px] text-muted-foreground/70">{s.n}</span>
              </div>
              <div className="text-[13.5px] font-semibold text-white">{s.title}</div>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{s.text}</p>
            </CardContent>
            {i < 2 && (
              <span className="absolute -right-2.5 top-1/2 z-10 hidden size-5 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-background text-muted-foreground lg:flex">
                <ArrowRight className="size-3" />
              </span>
            )}
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {/* Left: connect + tools */}
        <div className="space-y-4 xl:col-span-2">
          <Card className="card-glow border-white/8 bg-card/80">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-[14px] text-white">
                <Plug className="size-4 text-indigo-300" /> Connect an agent to Superior
              </CardTitle>
              <p className="text-[11.5px] text-muted-foreground">
                The MCP server runs locally over stdio and talks to this app on <span className="mono">:3000</span>. No extra process to host.
              </p>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="claude">
                <TabsList className="h-9 bg-white/[0.04] p-1">
                  {Object.entries(SNIPPETS).map(([k, v]) => (
                    <TabsTrigger key={k} value={k} className="px-3 text-[12px]">
                      {v.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {Object.entries(SNIPPETS).map(([k, v]) => (
                  <TabsContent key={k} value={k} className="mt-3">
                    <div className="overflow-hidden rounded-xl border border-white/8 bg-black/35">
                      <div className="flex items-center justify-between border-b border-white/8 bg-white/[0.025] px-3 py-2">
                        <span className="mono inline-flex items-center gap-2 text-[11px] text-muted-foreground">
                          <Terminal className="size-3.5" /> {v.file}
                        </span>
                        <Button variant="ghost" size="sm" onClick={() => copy(v.code, k)} className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground">
                          {copied === k ? <Check className="size-3 text-emerald-300" /> : <Copy className="size-3" />} {copied === k ? "Copied" : "Copy"}
                        </Button>
                      </div>
                      <pre className="scroll-thin overflow-x-auto p-3.5 text-[11.5px] leading-relaxed text-foreground/85">{v.code}</pre>
                    </div>
                    <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">{v.note}</p>
                  </TabsContent>
                ))}
              </Tabs>
              <div className="mt-3 rounded-lg border border-white/8 bg-white/[0.025] px-3 py-2 text-[11.5px] leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground/85">Handoff demo:</span> ask Claude Code to debug an open error (“Use Superior: report the error, record what you tried, verify the fix with evidence”), then start a fresh Codex or OpenCode session and ask what is known about that error. It recalls the dead ends and the verified fix — no re-debugging.
              </div>
            </CardContent>
          </Card>

          <Card className="border-white/8 bg-card/80">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-[14px] text-white">
                  <BrainCircuit className="size-4 text-fuchsia-300" /> Tools exposed by the Superior MCP server
                </CardTitle>
                <Badge variant="outline" className="h-5 border-white/10 px-2 text-[10.5px] text-muted-foreground">{TOOLS.length} tools</Badge>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {TOOLS.map((t) => (
                <div key={t.name} className="rounded-lg border border-white/7 bg-white/[0.02] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="mono text-[11.5px] font-medium text-indigo-200">{t.name}</span>
                    <Badge variant="outline" className={`h-4.5 px-1.5 text-[9.5px] ${TAG_COLORS[t.tag]}`}>{t.tag}</Badge>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{t.desc}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Right: agents + hindsight layer */}
        <div className="space-y-4">
          <Card className="border-white/8 bg-card/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-[14px] text-white">Agents in sync</CardTitle>
              <p className="text-[11.5px] text-muted-foreground">Who has been reading and writing the brain</p>
            </CardHeader>
            <CardContent className="space-y-2">
              {agentStats.size === 0 && <div className="py-3 text-center text-[12px] text-muted-foreground">No agent activity recorded yet.</div>}
              {[...agentStats.entries()].map(([name, s]) => (
                <div key={name} className="flex items-center justify-between rounded-lg border border-white/7 bg-white/[0.025] px-3 py-2">
                  <AgentPill name={name} />
                  <div className="text-right">
                    <div className="text-[11.5px] text-foreground/90">{s.actions} actions</div>
                    <div className="text-[10.5px] text-muted-foreground">{timeAgo(s.last)}</div>
                  </div>
                </div>
              ))}
              <div className="mt-2 rounded-lg border border-dashed border-white/10 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                Connect Claude Code, Codex and OpenCode to the same project — every action lands in this same event log and Hindsight bank.
              </div>
            </CardContent>
          </Card>

          <Card className="border-white/8 bg-card/80">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-[14px] text-white">
                <GitBranch className="size-4 text-emerald-300" /> Hindsight native layer
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-[12px]">
              <Row label="API server" value="http://localhost:8888" />
              <Row label="Memory bank" value="superior" mono />
              <Row label="Bank MCP" value="http://localhost:8888/mcp/superior/" mono />
              <Row label="Control Plane" value="http://localhost:9999" />
              <div className="rounded-lg border border-white/8 bg-white/[0.025] px-3 py-2 text-[11.5px] leading-relaxed text-muted-foreground">
                Superior owns the typed workflow layer (errors, tasks, decisions). Hindsight owns memory: retain · recall · reflect · observations · living Pages. Both are inspectable and open.
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Activity table */}
      <Card className="mt-4 border-white/8 bg-card/80">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-[14px] text-white">Agent &amp; project activity</CardTitle>
            <span className="text-[11px] text-muted-foreground">Latest {Math.min(agentEvents.length, 14)} events</span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="divide-y divide-white/[0.05]">
            {agentEvents.slice(0, 14).map((e) => (
              <div key={e.id} className="flex items-start gap-3 px-4 py-2.5">
                <AgentAvatar name={e.actor || "System"} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[12px] font-medium text-foreground/95">{e.actor}</span>
                    <span className="text-[12.5px] text-foreground/85">{e.title}</span>
                  </div>
                  <div className="truncate text-[11.5px] text-muted-foreground">{e.detail}</div>
                </div>
                <span className="shrink-0 text-[10.5px] text-muted-foreground">{timeAgo(e.created_at)}</span>
              </div>
            ))}
            {agentEvents.length === 0 && <div className="px-4 py-8 text-center text-[12px] text-muted-foreground">No activity yet.</div>}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[11.5px] text-muted-foreground">{label}</span>
      <span className={`truncate text-[11.5px] text-foreground/90 ${mono ? "mono" : ""}`}>{value}</span>
    </div>
  );
}
