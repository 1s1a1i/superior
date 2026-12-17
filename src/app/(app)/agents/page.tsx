"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ArrowUpRight,
  Check,
  Copy,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Workflow,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AgentAvatar, AgentPill, PageHeader } from "@/components/ui-kit";
import { timeAgo } from "@/lib/format";

// Snippets are generated from the app's runtime facts (current MCP server path + API URL),
// so they stay correct wherever Superior is checked out or however it is hosted.
function buildSnippets(mcpPath: string, apiUrl: string): Record<string, { label: string; file: string; code: string; note: string }> {
  return {
    claude: {
      label: "Claude Code",
      file: "one command",
      code: `claude mcp add superior \\
  -e SUPERIOR_API_URL=${apiUrl} \\
  -e SUPERIOR_AGENT_NAME=claude-code \\
  -- node ${mcpPath}`,
      note: "Adds Superior at user scope. Verify with `claude mcp list`, then ask Claude Code: “Use Superior to get project context before we start.”",
    },
    codex: {
      label: "Codex CLI",
      file: "~/.codex/config.toml",
      code: `[mcp_servers.superior]
command = "node"
args = ["${mcpPath}"]
env = { SUPERIOR_API_URL = "${apiUrl}", SUPERIOR_AGENT_NAME = "codex" }
startup_timeout_sec = 20
tool_timeout_sec = 180`,
      note: "Codex reads TOML under [mcp_servers.<name>] — a Claude-style mcpServers JSON block is silently ignored (that was error E-103).",
    },
    opencode: {
      label: "OpenCode",
      file: "opencode.json",
      code: `{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "superior": {
        "type": "local",
        "command": ["node", "${mcpPath}"],
        "enabled": true,
        "environment": {
          "SUPERIOR_API_URL": "${apiUrl}",
          "SUPERIOR_AGENT_NAME": "opencode"
        }
      }
    }
  }
}`,
      note: "Merged into your OpenCode config automatically. Restart OpenCode after adding or editing the server.",
    },
  };
}

interface RuntimeInfo {
  apiUrl: string;
  mcpPath: string;
  controlPlaneUrl: string;
  hindsightUrl: string;
  bank: string;
}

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

const TAB_CLASS =
  "h-8 flex-none rounded-full border-0 px-3.5 text-[12.5px] font-medium text-neutral-400 shadow-none transition-colors hover:bg-transparent hover:text-neutral-200 data-active:border-0 data-active:bg-white/[0.1] data-active:text-white dark:data-active:border-0 dark:data-active:bg-white/[0.1] dark:data-active:text-white dark:data-active:shadow-none";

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
  const [runtime, setRuntime] = useState<RuntimeInfo | null>(null);

  useEffect(() => {
    fetch("/api/brain/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((s) => {
        if (!s?.server) return;
        setRuntime({
          apiUrl: s.server.api_url || "http://localhost:3000",
          mcpPath: s.server.mcp_path || "mcp/server.mjs",
          controlPlaneUrl: s.server.control_plane_url || "http://localhost:9999",
          hindsightUrl: s.hindsight?.url || "http://localhost:8888",
          bank: s.hindsight?.bank || "superior",
        });
      })
      .catch(() => {});
  }, []);

  const apiUrl = runtime?.apiUrl || "http://localhost:3000";
  const mcpPath = runtime?.mcpPath || "mcp/server.mjs";
  const snippets = buildSnippets(mcpPath, apiUrl);
  const controlPlaneUrl = runtime?.controlPlaneUrl || "http://localhost:9999";
  const hindsightUrl = runtime?.hindsightUrl || "http://localhost:8888";
  const bank = runtime?.bank || "superior";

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
            <Button variant="outline" size="sm" nativeButton={false} render={<a href={controlPlaneUrl} target="_blank" rel="noreferrer" />}>
              <ArrowUpRight className="size-3.5" /> Hindsight explorer
            </Button>
            <Button variant="outline" size="sm" onClick={load}>
              <RefreshCw className="size-3.5" /> Refresh activity
            </Button>
          </>
        }
      />

      {/* Flow */}
      <div className="mb-3 grid grid-cols-1 gap-3 md:grid-cols-3">
        {[
          {
            n: "01",
            icon: Sparkles,
            title: "Recall before working",
            text: "A new session calls get_project_context and recall_memory. It learns what shipped, what is in flight, which decisions are settled and which dead ends not to retry.",
          },
          {
            n: "02",
            icon: Workflow,
            title: "Work & record attempts",
            text: "While working it reports errors (fingerprinted & deduped), records each debugging attempt, and moves tasks. Failures are kept as dead ends on purpose.",
          },
          {
            n: "03",
            icon: ShieldCheck,
            title: "Verify & teach the brain",
            text: "Only verify_fix with evidence marks a case resolved. Superior sync-retains the case into Hindsight and refreshes the Known Failure Patterns page for every future agent.",
          },
        ].map((s) => (
          <Card key={s.n} className="py-0">
            <div className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <s.icon className="size-4 text-neutral-400" />
                <span className="mono text-[11px] text-neutral-600">{s.n}</span>
              </div>
              <div className="text-[14px] font-semibold text-white">{s.title}</div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-neutral-400">{s.text}</p>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        {/* Left column */}
        <div className="space-y-3 xl:col-span-2">
          <Card className="py-0">
            <div className="px-5 pt-5">
              <h2 className="text-[15px] font-semibold tracking-tight text-white">Connect an agent to Superior</h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-neutral-500">
                The MCP server runs locally over stdio and talks to this app&apos;s REST API at <span className="mono text-neutral-400">{apiUrl}</span>. No extra process to host.
              </p>
            </div>
            <div className="px-5 pb-5 pt-4">
              <Tabs defaultValue="claude">
                <TabsList className="no-scrollbar h-10 max-w-full justify-start overflow-x-auto rounded-full border border-white/[0.07] bg-white/[0.03] p-1">
                  {Object.entries(snippets).map(([k, v]) => (
                    <TabsTrigger key={k} value={k} className={TAB_CLASS}>
                      {v.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {Object.entries(snippets).map(([k, v]) => (
                  <TabsContent key={k} value={k} className="mt-3">
                    <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#1a1a1a]">
                      <div className="flex items-center justify-between border-b border-white/[0.07] px-3.5 py-2">
                        <span className="mono inline-flex items-center gap-2 text-[11px] text-neutral-500">
                          <Terminal className="size-3.5" /> {v.file}
                        </span>
                        <Button variant="ghost" size="xs" onClick={() => copy(v.code, k)}>
                          {copied === k ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />} {copied === k ? "Copied" : "Copy"}
                        </Button>
                      </div>
                      <pre className="scroll-thin overflow-x-auto p-4 text-[11.5px] leading-relaxed text-neutral-300">{v.code}</pre>
                    </div>
                    <p className="mt-2.5 text-[12px] leading-relaxed text-neutral-500">{v.note}</p>
                  </TabsContent>
                ))}
              </Tabs>
              <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3 text-[12px] leading-relaxed text-neutral-400">
                <span className="font-medium text-neutral-200">Handoff demo:</span> run <span className="mono text-neutral-300">node scripts/demo-handoff.mjs --reset</span> then{" "}
                <span className="mono text-neutral-300">node scripts/demo-handoff.mjs</span>. Claude Code verifies a fix for E-104 through the MCP server, then a fresh Codex
                session recalls the dead ends and the verified fix — no re-debugging.
              </div>
            </div>
          </Card>

          <Card className="py-0">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
              <h2 className="text-[15px] font-semibold tracking-tight text-white">Tools exposed by the Superior MCP server</h2>
              <span className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[11px] text-neutral-400">{TOOLS.length} tools</span>
            </div>
            <div className="grid grid-cols-1 gap-x-6 px-5 py-1 md:grid-cols-2">
              {TOOLS.map((t) => (
                <div key={t.name} className="border-b border-white/[0.06] py-3.5 md:[&:nth-last-child(-n+1)]:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="mono text-[12px] font-medium text-neutral-100">{t.name}</span>
                    <span className="text-[10.5px] text-neutral-600">{t.tag}</span>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-neutral-500">{t.desc}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-3">
          <Card className="py-0">
            <div className="px-5 pt-5">
              <h2 className="text-[15px] font-semibold tracking-tight text-white">Agents in sync</h2>
              <p className="mt-0.5 text-[12px] text-neutral-500">Who has been reading and writing the brain</p>
            </div>
            <div className="mt-2 px-5 pb-5">
              {agentStats.size === 0 && <div className="py-4 text-center text-[12.5px] text-neutral-500">No agent activity recorded yet.</div>}
              {[...agentStats.entries()].map(([name, s]) => (
                <div key={name} className="flex items-center justify-between border-b border-white/[0.06] py-3 last:border-0">
                  <AgentPill name={name} />
                  <div className="text-right">
                    <div className="text-[12px] text-neutral-300">{s.actions} actions</div>
                    <div className="text-[11px] text-neutral-500">{timeAgo(s.last)}</div>
                  </div>
                </div>
              ))}
              <p className="mt-3 rounded-xl border border-dashed border-white/[0.08] px-3.5 py-3 text-[11.5px] leading-relaxed text-neutral-500">
                Connect Claude Code, Codex and OpenCode to the same project — every action lands in this event log and the same Hindsight bank.
              </p>
            </div>
          </Card>

          <Card className="py-0">
            <div className="px-5 pt-5">
              <h2 className="text-[15px] font-semibold tracking-tight text-white">Hindsight native layer</h2>
            </div>
            <div className="px-5 pb-5 pt-3">
              <div className="divide-y divide-white/[0.06] text-[12px]">
                <Row label="API server" value={hindsightUrl} />
                <Row label="Memory bank" value={bank} mono />
                <Row label="Bank MCP" value={`${hindsightUrl}/mcp/${bank}/`} mono />
                <Row label="Control Plane" value={controlPlaneUrl} />
              </div>
              <p className="mt-3.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-3 text-[12px] leading-relaxed text-neutral-500">
                Superior owns the typed workflow layer (errors, tasks, decisions). Hindsight owns memory: retain · recall · reflect · observations · living Pages. Both are open and inspectable.
              </p>
            </div>
          </Card>
        </div>
      </div>

      {/* Activity */}
      <Card className="mt-3 py-0">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
          <h2 className="text-[15px] font-semibold tracking-tight text-white">Agent &amp; project activity</h2>
          <span className="text-[11.5px] text-neutral-500">Latest {Math.min(agentEvents.length, 14)} events</span>
        </div>
        <div className="divide-y divide-white/[0.06] px-5">
          {agentEvents.slice(0, 14).map((e) => (
            <div key={e.id} className="flex items-start gap-3 py-3">
              <AgentAvatar name={e.actor || "System"} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[12.5px] font-medium text-neutral-100">{e.actor}</span>
                  <span className="text-[12.5px] text-neutral-300">{e.title}</span>
                </div>
                <div className="truncate text-[12px] text-neutral-500">{e.detail}</div>
              </div>
              <span className="shrink-0 text-[11px] text-neutral-500">{timeAgo(e.created_at)}</span>
            </div>
          ))}
          {agentEvents.length === 0 && <div className="py-10 text-center text-[12.5px] text-neutral-500">No activity yet.</div>}
        </div>
      </Card>
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-[12px] text-neutral-500">{label}</span>
      <span className={`truncate text-[12px] text-neutral-200 ${mono ? "mono text-[11px]" : ""}`}>{value}</span>
    </div>
  );
}
