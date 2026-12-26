import type { ReactNode } from "react";

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export interface BarDatum {
  label: string;
  value: number;
  max?: number;
  color?: string;
  unit?: string;
  sublabel?: string;
}

/** Crisp circular radial progress gauge (ideal for 100" TV wallboards). */
export function RadialGauge({
  value,
  max = 100,
  size = 112,
  strokeWidth = 10,
  color = "#10b981",
  trackColor = "#1e293b",
  label,
  sublabel,
  valueText,
}: {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  label?: string;
  sublabel?: string;
  valueText?: string;
}) {
  const safeMax = max > 0 ? max : 100;
  const pct = Math.min(1, Math.max(0, value / safeMax));
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const dash = circ * pct;

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={trackColor}
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circ}`}
            style={{ transition: "stroke-dasharray 0.5s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-[1.15em] font-bold leading-none text-slate-100">
            {valueText ?? `${Math.round(pct * 100)}%`}
          </span>
          {sublabel && (
            <span className="mt-1 font-mono text-[0.58em] text-slate-400">{sublabel}</span>
          )}
        </div>
      </div>
      {label && (
        <div className="mt-1.5 font-mono text-[0.68em] uppercase tracking-wider text-slate-400">
          {label}
        </div>
      )}
    </div>
  );
}

/** Multi-segment SVG Donut chart with side legend. */
export function DonutBreakdownChart({
  slices,
  centerValue,
  centerLabel,
  size = 136,
  strokeWidth = 18,
}: {
  slices: DonutSlice[];
  centerValue: ReactNode;
  centerLabel?: string;
  size?: number;
  strokeWidth?: number;
}) {
  const valid = slices.filter((s) => s.value > 0);
  const total = valid.reduce((acc, s) => acc + s.value, 0);
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;

  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="#1e293b"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            valid.map((s) => {
              const frac = s.value / total;
              const segLen = frac * circ;
              const gap = valid.length > 1 ? Math.min(2.5, segLen * 0.25) : 0;
              const dash = Math.max(0.5, segLen - gap);
              const curOffset = offset;
              offset += segLen;
              return (
                <circle
                  key={s.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${dash} ${circ - dash}`}
                  strokeDashoffset={-curOffset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-[1.25em] font-bold leading-none text-slate-100">
            {centerValue}
          </span>
          {centerLabel && (
            <span className="mt-1 font-mono text-[0.58em] uppercase text-slate-400">
              {centerLabel}
            </span>
          )}
        </div>
      </div>

      <div className="min-w-[130px] flex-1 space-y-1.5 text-[0.76em]">
        {slices.map((s) => {
          const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
          return (
            <div key={s.label} className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: s.color }}
                />
                <span className="truncate text-slate-300">{s.label}</span>
              </div>
              <span className="shrink-0 font-mono font-semibold text-slate-100">
                {s.value}
                <span className="ml-1 text-[0.85em] text-slate-500">({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Grafana-style live rolling area sparkline chart. */
export function SparklineAreaChart({
  values,
  timestamps,
  color = "#22d3ee",
  unit = "",
  label,
  currentValue,
  height = 84,
  minValue,
  maxValue,
}: {
  values: number[];
  timestamps?: string[];
  color?: string;
  unit?: string;
  label: string;
  currentValue: string;
  height?: number;
  minValue?: number;
  maxValue?: number;
}) {
  const w = 280;
  const h = height;
  const padX = 6;
  const padY = 10;
  const pts = values.length === 1 ? [values[0], values[0]] : values;
  const lo = minValue ?? (pts.length ? Math.min(...pts) : 0);
  const rawHi = maxValue ?? (pts.length ? Math.max(...pts) : 100);
  const hi = rawHi <= lo ? lo + 1 : rawHi;
  const gradId = `spark-${label.replace(/[^a-zA-Z0-9]/g, "")}`;

  const coords = pts.map((v, i) => {
    const x = padX + (pts.length > 1 ? (i / (pts.length - 1)) * (w - padX * 2) : (w - padX * 2) / 2);
    const norm = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    const y = h - padY - norm * (h - padY * 2);
    return { x, y, v };
  });

  const linePath = coords.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPath =
    coords.length > 0
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(h - padY).toFixed(1)} L${coords[0].x.toFixed(1)},${(h - padY).toFixed(1)} Z`
      : "";
  const last = coords[coords.length - 1];

  return (
    <div className="rounded-lg border border-slate-800/90 bg-noc-bg/75 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[0.68em] uppercase tracking-wider text-slate-400">
          {label}
        </span>
        <span className="font-mono text-[1.15em] font-bold" style={{ color }}>
          {currentValue}
          {unit}
        </span>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="mt-1.5 w-full overflow-visible" style={{ height }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.38" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {/* Subtle horizontal reference gridlines */}
        {[0.25, 0.5, 0.75].map((f) => {
          const gy = padY + f * (h - padY * 2);
          return (
            <line
              key={f}
              x1={padX}
              x2={w - padX}
              y1={gy}
              y2={gy}
              stroke="#1e293b"
              strokeWidth={0.8}
              strokeDasharray="3,3"
            />
          );
        })}
        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth={2.2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {last && <circle cx={last.x} cy={last.y} r={3.5} fill={color} stroke="#020617" strokeWidth={1.5} />}
      </svg>

      <div className="mt-1 flex justify-between font-mono text-[0.6em] text-slate-500">
        <span>{timestamps?.[0] || "start"}</span>
        <span>
          min {pts.length ? Math.min(...pts).toFixed(1) : "—"} · max{" "}
          {pts.length ? Math.max(...pts).toFixed(1) : "—"}
          {unit}
        </span>
        <span>{timestamps?.[timestamps.length - 1] || "now"}</span>
      </div>
    </div>
  );
}

/** Vertical Column Bar Chart (great for Alert Severities or Ping Latency per Core Device). */
export function VerticalColumnChart({
  data,
  height = 128,
  unit = "",
}: {
  data: BarDatum[];
  height?: number;
  unit?: string;
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.max ?? d.value));

  return (
    <div className="w-full">
      <div
        className="flex items-end justify-between gap-2 border-b border-slate-800 px-1 pt-4"
        style={{ height }}
      >
        {data.map((d) => {
          const pct = Math.min(100, Math.max(d.value > 0 ? 8 : 2, Math.round((d.value / maxVal) * 100)));
          const col = d.color || "#22d3ee";
          return (
            <div key={d.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1 min-w-0">
              <span className="font-mono text-[0.66em] font-bold text-slate-200">
                {d.value}
                {unit}
              </span>
              <div className="flex w-full flex-1 items-end justify-center">
                <div
                  className="w-full max-w-[38px] rounded-t-md transition-all duration-500"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: col,
                    boxShadow: d.value > 0 ? `0 0 12px ${col}44` : undefined,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between gap-2 px-1">
        {data.map((d) => (
          <div
            key={d.label}
            title={d.label}
            className="flex-1 truncate text-center font-mono text-[0.62em] text-slate-400"
          >
            {d.label}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Ranked Horizontal Bar Chart with percentage fill & thresholds. */
export function HorizontalBarChart({ data, defaultMax }: { data: BarDatum[]; defaultMax?: number }) {
  const autoMax = Math.max(1, ...data.map((d) => d.max ?? d.value));
  const scaleMax = defaultMax ?? autoMax;

  return (
    <div className="space-y-2.5">
      {data.map((d) => {
        const cap = d.max ?? scaleMax;
        const pct = Math.min(100, Math.max(d.value > 0 ? 4 : 0, Math.round((d.value / cap) * 100)));
        const col = d.color || "#22d3ee";
        return (
          <div key={d.label} className="space-y-1 text-[0.78em]">
            <div className="flex items-center justify-between gap-2 font-mono">
              <div className="min-w-0 truncate text-slate-200">
                {d.label}
                {d.sublabel && <span className="ml-1.5 text-[0.85em] text-slate-500">{d.sublabel}</span>}
              </div>
              <span className="shrink-0 font-bold" style={{ color: col }}>
                {d.value}
                {d.unit || ""}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800/90">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${pct}%`, backgroundColor: col }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
