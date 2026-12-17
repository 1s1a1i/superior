"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { agentColor, initials } from "@/lib/format";

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1">
        {eyebrow && (
          <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-500">{eyebrow}</div>
        )}
        <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-neutral-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const STATUS_DOTS: Record<string, string> = {
  // tasks
  backlog: "bg-neutral-500",
  todo: "bg-sky-400",
  in_progress: "bg-amber-400",
  review: "bg-violet-400",
  done: "bg-emerald-400",
  // features
  planned: "bg-neutral-500",
  beta: "bg-sky-400",
  shipped: "bg-emerald-400",
  // errors
  open: "bg-rose-400",
  investigating: "bg-amber-400",
  resolved: "bg-emerald-400",
  // decisions
  accepted: "bg-emerald-400",
  proposed: "bg-amber-400",
  superseded: "bg-neutral-500",
  // github
  closed: "bg-rose-400",
  merged: "bg-violet-400",
  // attempts / memory
  failed: "bg-rose-400",
  partial: "bg-amber-400",
  worked: "bg-emerald-400",
  stored: "bg-emerald-400",
  queued: "bg-amber-400",
  // severity
  low: "bg-neutral-500",
  medium: "bg-amber-400",
  high: "bg-orange-400",
  critical: "bg-rose-400",
};

export function StatusBadge({ status, label, className = "" }: { status: string; label?: string; className?: string }) {
  const dot = STATUS_DOTS[status] || "bg-neutral-500";
  return (
    <span
      className={`inline-flex h-6 w-fit shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 text-[11px] font-medium capitalize text-neutral-300 ${className}`}
    >
      <span className={`size-1.5 shrink-0 rounded-full ${dot}`} />
      {label || status.replace(/_/g, " ")}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const tone = priority === "P0" ? "text-neutral-100" : priority === "P1" ? "text-neutral-400" : "text-neutral-500";
  return (
    <span className={`mono inline-flex h-5 items-center rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 text-[10px] font-medium ${tone}`}>
      {priority}
    </span>
  );
}

export function AgentAvatar({ name, size = "sm" }: { name: string; size?: "sm" | "md" }) {
  // Monochrome avatars keep the palette calm; tone comes from the name so agents stay distinguishable.
  const cls = agentColor(name);
  const s = size === "md" ? "size-8 text-[11.5px]" : "size-5 text-[9.5px]";
  return (
    <span
      className={`inline-flex ${s} shrink-0 items-center justify-center rounded-full border font-semibold ${cls}`}
      title={name}
    >
      {initials(name)}
    </span>
  );
}

export function AgentPill({ name }: { name: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] text-neutral-300">
      <AgentAvatar name={name} />
      <span className="max-w-[130px] truncate">{name}</span>
    </span>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] text-neutral-400 transition-colors hover:text-white"
    >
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
