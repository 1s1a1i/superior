export function timeAgo(iso?: string | null): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const diff = Date.now() - t;
  const abs = Math.abs(diff);
  const future = diff < 0;
  const mins = Math.round(abs / 60000);
  let out: string;
  if (mins < 1) out = "just now";
  else if (mins < 60) out = `${mins}m`;
  else if (mins < 60 * 24) out = `${Math.round(mins / 60)}h`;
  else if (mins < 60 * 24 * 30) out = `${Math.round(mins / (60 * 24))}d`;
  else out = `${Math.round(mins / (60 * 24 * 30))}mo`;
  if (out === "just now") return out;
  return future ? `in ${out}` : `${out} ago`;
}

export function formatDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + " · " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function shortSha(iso?: string | null): string {
  return iso ? iso.slice(0, 10) : "—";
}

export function initials(name: string): string {
  const parts = (name || "?").split(/[\s_-]+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
}

export function agentColor(name: string): string {
  // Calm, monochrome avatars — identity comes from initials, not colour.
  const n = (name || "").toLowerCase();
  if (n.includes("human") || n.includes("team") || n.includes("vishruth")) return "bg-white/[0.12] text-neutral-100 border-white/15";
  if (n.includes("hindsight")) return "bg-white/[0.04] text-neutral-300 border-white/10";
  return "bg-white/[0.08] text-neutral-200 border-white/10";
}
