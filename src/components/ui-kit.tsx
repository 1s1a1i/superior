"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { agentColor, initials } from "@/lib/format";

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-300/80">{eyebrow}</div>
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-white">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  // tasks
  backlog: "border-zinc-500/25 bg-zinc-500/10 text-zinc-300",
  todo: "border-sky-500/25 bg-sky-500/10 text-sky-300",
  in_progress: "border-amber-500/25 bg-amber-500/10 text-amber-300",
  review: "border-violet-500/25 bg-violet-500/10 text-violet-300",
  done: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  // features
  planned: "border-zinc-500/25 bg-zinc-500/10 text-zinc-300",
  beta: "border-sky-500/25 bg-sky-500/10 text-sky-300",
  shipped: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  // errors
  open: "border-rose-500/25 bg-rose-500/10 text-rose-300",
  investigating: "border-amber-500/25 bg-amber-500/10 text-amber-300",
  resolved: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  // decisions
  accepted: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  proposed: "border-amber-500/25 bg-amber-500/10 text-amber-300",
  superseded: "border-zinc-500/25 bg-zinc-500/10 text-zinc-400",
  // github
  closed: "border-rose-500/25 bg-rose-500/10 text-rose-300",
  merged: "border-violet-500/25 bg-violet-500/10 text-violet-300",
  // attempts / memory
  failed: "border-rose-500/25 bg-rose-500/10 text-rose-300",
  partial: "border-amber-500/25 bg-amber-500/10 text-amber-300",
  worked: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  stored: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  queued: "border-amber-500/25 bg-amber-500/10 text-amber-300",
  // severity
  low: "border-zinc-500/25 bg-zinc-500/10 text-zinc-300",
  medium: "border-amber-500/25 bg-amber-500/10 text-amber-300",
  high: "border-orange-500/25 bg-orange-500/10 text-orange-300",
  critical: "border-rose-500/25 bg-rose-500/10 text-rose-300",
};

export function StatusBadge({ status, label, className = "" }: { status: string; label?: string; className?: string }) {
  const cls = STATUS_STYLES[status] || "border-zinc-500/25 bg-zinc-500/10 text-zinc-300";
  return (
    <Badge variant="outline" className={`${cls} h-5 rounded-md px-2 text-[10.5px] font-medium capitalize ${className}`}>
      {label || status.replace(/_/g, " ")}
    </Badge>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const map: Record<string, string> = {
    P0: "border-rose-500/25 bg-rose-500/10 text-rose-300",
    P1: "border-amber-500/25 bg-amber-500/10 text-amber-300",
    P2: "border-zinc-500/25 bg-zinc-500/10 text-zinc-400",
  };
  return (
    <span className={`mono inline-flex h-5 items-center rounded-md border px-1.5 text-[10px] font-semibold ${map[priority] || map.P2}`}>{priority}</span>
  );
}

export function AgentAvatar({ name, size = "sm" }: { name: string; size?: "sm" | "md" }) {
  const cls = agentColor(name);
  const s = size === "md" ? "size-8 text-[12px]" : "size-5 text-[9.5px]";
  return (
    <span className={`inline-flex ${s} shrink-0 items-center justify-center rounded-full border font-semibold ${cls}`} title={name}>
      {initials(name)}
    </span>
  );
}

export function AgentPill({ name }: { name: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-foreground/90">
      <AgentAvatar name={name} />
      <span className="max-w-[130px] truncate">{name}</span>
    </span>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-[13px] font-semibold tracking-tight text-foreground">{children}</h2>
      {action}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="mb-4 inline-flex items-center gap-1.5 text-[12px] text-muted-foreground transition-colors hover:text-foreground">
      ← {children}
    </Link>
  );
}

export function Spinner({ className = "size-4" }: { className?: string }) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
      role="status"
      aria-label="loading"
    />
  );
}
