"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowUpRight,
  Check,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Workflow,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AgentAvatar, AgentPill, PageHeader } from "@/components/ui-kit";
import { useProject } from "@/components/project-context";
import { timeAgo } from "@/lib/format";

const selectCls =
  "h-9 w-full rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 text-[13px] text-neutral-200 outline-none transition-colors focus:border-white/30";

function buildHttpSnippets(mcpUrl: string, token: string) {
  const t = token || "<YOUR_AGENT_TOKEN>";
  return {
    claude: {
      label: "Claude Code",
      file: "one command",
      code: `claude mcp add --transport http superior ${mcpUrl} \\\n  --header "Authorization: Bearer ${t}"`,
      note: "Adds Superior's hosted MCP server (Streamable HTTP) at user scope — no local files or background process needed. Verify with `claude mcp list`, then ask: “Use Superior to get project context before we start.”",
    },
    codex: {
      label: "Codex CLI",
      file: "~/.codex/config.toml",
      code: `[mcp_servers.superior]\nurl = "${mcpUrl}"\nhttp_headers = { Authorization = "Bearer ${t}" }\nstartup_timeout_sec = 20\ntool_timeout_sec = 180`,
      note: "Codex reads TOML under [mcp_servers.<name>] — a Claude-style mcpServers JSON block is silently ignored (that was error E-103).",
    },
    opencode: {
      label: "OpenCode",
      file: "opencode.json",
      code: JSON.stringify(
        {
          $schema: "https://opencode.ai/config.json",
          mcp: {
            superior: {
              type: "remote",
              url: mcpUrl,
              headers: { Authorization: `Bearer ${t}` },
              enabled: true,
            },
          },
        },
        null,
        2
      ),
      note: "Merge into your OpenCode config and restart OpenCode. The Authorization header scopes the agent to this one project.",
    },
    generic: {
      label: "Any MCP client",
      file: "mcp.json",
      code: JSON.stringify(
        {
          mcpServers: {
            superior: {
              type: "http",
              url: mcpUrl,
              headers: { Authorization: `Bearer ${t}` },
            },
          },
        },
        null,
        2
      ),
      note: "Streamable HTTP transport with Bearer auth. One token is bound to exactly one project and can be revoked at any time.",
    },
  };
}

interface TokenRow {
  id: string;
  label: string;
  agent: string | null;
  token_prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

interface RuntimeInfo {
  apiUrl: string;
  mcpUrl: string;
  mcpPath: string;
  controlPlaneUrl: string;
  hindsightUrl: string;
  bank: string;
}

const AGENTS = ["Claude Code", "Codex", "OpenCode", "Cursor", "Other"];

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
  const { api, isDemo } = useProject();
  const [copied, setCopied] = useState("");
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [runtime, setRuntime] = useState<RuntimeInfo | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [newToken, setNewToken] = useState<{ token: string; label: string; agent: string | null } | null>(null);
  const [creating, setCreating] = useState(false);
  const [tokenForm, setTokenForm] = useState({ agent: "Claude Code", label: "" });

  const loadProject = useCallback(async () => {
    try {
      const r = await fetch(api(""), { cache: "no-store" });
      if (!r.ok) return;
      const j = await r.json();
      setCanManage(!!j.access?.can_manage);
      setTokens(j.tokens || []);
    } catch {
      /* ignore */
    }
  }, [api]);

  useEffect(() => {
    fetch(api("/brain/status"), { cache: "no-store" })
      .then((r) => r.json())
      .then((s) => {
        if (!s?.server) return;
        setRuntime({
          apiUrl: s.server.api_url || "http://localhost:3000",
          mcpUrl: s.server.mcp_http_url || `${s.server.api_url || "http://localhost:3000"}/api/mcp`,
          mcpPath: s.server.mcp_path || "mcp/server.mjs",
          controlPlaneUrl: s.server.control_plane_url || "https://ui.hindsight.ai",
          hindsightUrl: s.hindsight?.url || "",
          bank: s.hindsight?.bank || "",
        });
      })
      .catch(() => {});
    loadProject();
  }, [api, loadProject]);

  const apiUrl = runtime?.apiUrl || "http://localhost:3000";
  const mcpUrl = runtime?.mcpUrl || "http://localhost:3000/api/mcp";
  const mcpPath = runtime?.mcpPath || "mcp/server.mjs";
  const controlPlaneUrl = runtime?.controlPlaneUrl || "https://ui.hindsight.ai";
  const hindsightUrl = runtime?.hindsightUrl || "";
  const bank = runtime?.bank || "";

  const snippets = useMemo(() => buildHttpSnippets(mcpUrl, newToken?.token || ""), [mcpUrl, newToken]);

  const load = useCallback(async () => {
    try {
      const j = await fetch(api("/activity?limit=150"), { cache: "no-store" }).then((r) => r.json());
      setEvents(j.events || []);
    } catch {
      setEvents([]);
    }
  }, [api]);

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

  async function createToken() {
    setCreating(true);
    try {
      const agent = tokenForm.agent;
      const label = tokenForm.label.trim() || agent;
      const res = await fetch(api("/tokens"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, agent }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not create token");
      setNewToken({ token: j.token.token, label: j.token.label, agent: j.token.agent });
      toast.success("Agent token created", { description: "Copy it now — it is shown only once." });
      setTokenForm({ agent, label: "" });
      loadProject();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setCreating(false);
    }
  }

  async function revokeToken(id: string) {
    try {
      const res = await fetch(api(`/tokens/${id}`), { method: "DELETE" });
      if (!res.ok) throw new Error("Revoke failed");
      toast.success("Token revoked");
      if (newToken) setNewToken(null);
      loadProject();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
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
  const activeTokens = tokens.filter((t) => !t.revoked_at);

  return (
    <div>
      <PageHeader
        eyebrow="Connect · recall · contribute"
        title="Any agent. One brain."
        subtitle="Superior exposes each project brain through a hosted MCP server. Claude Code, Codex, OpenCode or any MCP client gets the same context on connect, and every write flows back into Hindsight for the next agent."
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
          {/* Agent tokens */}
          <Card className="py-0">
            <div className="border-b border-white/[0.07] px-5 pt-5 pb-4">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-neutral-400" />
                <h2 className="text-[15px] font-semibold tracking-tight text-white">Agent access tokens</h2>
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-neutral-500">
                Create a token for each agent that should read and write this project through MCP. A token is bound to this project only and can be revoked any time.
              </p>
            </div>
            <div className="px-5 py-4">
              {!canManage ? (
                <div className="rounded-xl border border-dashed border-white/[0.1] px-4 py-4 text-[12.5px] leading-relaxed text-neutral-400">
                  {isDemo ? (
                    <>
                      You&apos;re viewing the public demo. To connect your own agent,{" "}
                      <Link href="/onboarding" className="text-neutral-100 underline underline-offset-4 hover:text-white">
                        create your own project
                      </Link>{" "}
                      or{" "}
                      <Link href="/login" className="text-neutral-100 underline underline-offset-4 hover:text-white">
                        sign in
                      </Link>
                      . The code snippets below work as soon as you generate a token for your project.
                    </>
                  ) : (
                    "Only a signed-in workspace member can manage agent tokens."
                  )}
                </div>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-[160px_1fr_auto] sm:items-end">
                    <div className="grid gap-1.5">
                      <Label className="text-[12px] text-neutral-400">Agent</Label>
                      <select value={tokenForm.agent} onChange={(e) => setTokenForm({ ...tokenForm, agent: e.target.value })} className={selectCls}>
                        {AGENTS.map((a) => (
                          <option key={a} value={a} className="bg-zinc-900">
                            {a}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid gap-1.5">
                      <Label className="text-[12px] text-neutral-400">Label</Label>
                      <Input
                        value={tokenForm.label}
                        onChange={(e) => setTokenForm({ ...tokenForm, label: e.target.value })}
                        placeholder="e.g. Thanvesh's laptop"
                        className="h-9 border-white/[0.1] bg-white/[0.03]"
                      />
                    </div>
                    <Button size="sm" onClick={createToken} disabled={creating} className="h-9">
                      <Plus className="size-3.5" /> {creating ? "Generating…" : "Generate token"}
                    </Button>
                  </div>

                  {newToken && (
                    <div className="mt-3 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.06] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[12px] text-emerald-200">
                          New token for <span className="font-medium">{newToken.label}</span> — copy it now, it won&apos;t be shown again.
                        </div>
                        <Button variant="ghost" size="xs" onClick={() => copy(newToken.token, "newtoken")}>
                          {copied === "newtoken" ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />} Copy token
                        </Button>
                      </div>
                      <code className="mono mt-2 block break-all rounded-lg border border-white/[0.08] bg-black/30 px-3 py-2 text-[11.5px] text-neutral-100">
                        {newToken.token}
                      </code>
                      <div className="mt-2 text-[11.5px] text-emerald-200/80">
                        The commands below are filled in with this token automatically. Once your agent makes its first MCP call, it shows up as connected.
                      </div>
                    </div>
                  )}

                  <div className="mt-4">
                    {activeTokens.length === 0 && !newToken && (
                      <div className="text-[12px] text-neutral-500">No active tokens yet — generate one above to connect an agent.</div>
                    )}
                    {tokens.map((t) => (
                      <div key={t.id} className="flex flex-wrap items-center gap-3 border-b border-white/[0.06] py-2.5 last:border-0">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[12.5px] font-medium text-neutral-100">{t.label}</span>
                            {t.agent && <span className="rounded-full border border-white/[0.08] px-2 py-0.5 text-[10.5px] text-neutral-400">{t.agent}</span>}
                            <code className="mono text-[10.5px] text-neutral-500">{t.token_prefix}…</code>
                            {t.revoked_at ? (
                              <span className="text-[10.5px] text-rose-300/80">revoked</span>
                            ) : t.last_used_at ? (
                              <span className="inline-flex items-center gap-1 text-[10.5px] text-emerald-300/90">
                                <span className="size-1.5 rounded-full bg-emerald-400" /> last used {timeAgo(t.last_used_at)}
                              </span>
                            ) : (
                              <span className="text-[10.5px] text-amber-300/80">waiting for first call</span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-neutral-500">created {timeAgo(t.created_at)}</div>
                        </div>
                        {!t.revoked_at && (
                          <Button variant="ghost" size="xs" onClick={() => revokeToken(t.id)} className="text-neutral-400 hover:text-rose-300">
                            <Trash2 className="size-3" /> Revoke
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </Card>

          {/* Connect snippets */}
          <Card className="py-0">
            <div className="px-5 pt-5">
              <h2 className="text-[15px] font-semibold tracking-tight text-white">Connect an agent over hosted MCP</h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-neutral-500">
                Hosted Streamable-HTTP MCP endpoint at <span className="mono text-neutral-400">{mcpUrl}</span>. No local server, no tunnel, no background process — works even when your laptop is off.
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
              {!newToken?.token && (
                <p className="mt-3 text-[11.5px] leading-relaxed text-neutral-500">
                  {canManage
                    ? "Snippets show a placeholder — generate a token above (or paste an existing one) and the commands update automatically."
                    : "Snippets show a placeholder — sign in and create a project to generate your token."}
                </p>
              )}
              <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3 text-[12px] leading-relaxed text-neutral-400">
                <span className="font-medium text-neutral-200">Prefer local stdio?</span> The bridge in <span className="mono text-neutral-300">mcp/server.mjs</span> works with the
                same token:{" "}
                <span className="mono break-all text-neutral-300">
                  claude mcp add superior -e SUPERIOR_API_URL={apiUrl} -e SUPERIOR_AGENT_TOKEN=&lt;token&gt; -e SUPERIOR_AGENT_NAME=claude-code -- node {mcpPath}
                </span>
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
                <Row label="API server" value={hindsightUrl || "—"} />
                <Row label="Memory bank" value={bank || "—"} mono />
                <Row label="Bank MCP" value={bank ? `${hindsightUrl}/mcp/${bank}/` : "—"} mono />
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
