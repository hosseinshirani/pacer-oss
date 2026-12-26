interface StatusPillProps {
  status: string;
  size?: "sm" | "md";
}

const STYLES: Record<string, string> = {
  active: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  connected: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  confirmed: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  planned: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  staged: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  running: "border-cyan-500/30 bg-cyan-500/10 text-cyan-300",
  undocumented: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  missing: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  failed: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  offline: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  decommissioning: "border-slate-500/30 bg-slate-500/10 text-slate-300",
};

const DOT_STYLES: Record<string, string> = {
  active: "bg-emerald-400",
  connected: "bg-emerald-400",
  confirmed: "bg-emerald-400",
  success: "bg-emerald-400",
  planned: "bg-sky-400",
  staged: "bg-amber-400",
  running: "bg-cyan-400 animate-pulse",
  undocumented: "bg-amber-400",
  missing: "bg-rose-400",
  failed: "bg-rose-400",
  offline: "bg-rose-400",
  decommissioning: "bg-slate-400",
};

export function StatusPill({ status, size = "sm" }: StatusPillProps) {
  const key = (status || "unknown").toLowerCase();
  const cls = STYLES[key] ?? "border-slate-700 bg-slate-800/80 text-slate-300";
  const dot = DOT_STYLES[key] ?? "bg-slate-400";
  const pad = size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium uppercase tracking-wider ${pad} ${cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {status || "unknown"}
    </span>
  );
}
