import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDown,
  Cable,
  CheckCircle2,
  GitBranch,
  HelpCircle,
} from "lucide-react";
import { api } from "../api/client";
import type { DeviceSummary, PathTraceResult } from "../types";
import { StatusPill } from "../components/StatusPill";

export function PathTracePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [devices, setDevices] = useState<DeviceSummary[]>([]);
  const [sourceSearch, setSourceSearch] = useState("");
  const [sourceId, setSourceId] = useState<string>(searchParams.get("source") || "");
  const [targetId, setTargetId] = useState<string>(searchParams.get("target") || "");
  const [trace, setTrace] = useState<PathTraceResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getDevices().then(setDevices).catch(() => {});
  }, []);

  const runTrace = async (src: string, tgt: string) => {
    if (!src) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.tracePath(Number(src), tgt ? Number(tgt) : null);
      setTrace(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to trace path");
      setTrace(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const src = searchParams.get("source");
    const tgt = searchParams.get("target") || "";
    if (src) {
      setSourceId(src);
      setTargetId(tgt);
      runTrace(src, tgt);
    }
  }, [searchParams]);

  const filteredDevices = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.primary_ip4.toLowerCase().includes(q) ||
        d.role_name.toLowerCase().includes(q) ||
        d.site_name.toLowerCase().includes(q)
    );
  }, [devices, sourceSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceId) return;
    const next: Record<string, string> = { source: sourceId };
    if (targetId) next.target = targetId;
    setSearchParams(next);
    runTrace(sourceId, targetId);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">
          Multi-Hop Path Trace
        </h1>
        <p className="mt-0.5 text-xs text-slate-400">
          Reconstruct upstream cable paths from any endpoint (PC, CCTV, AP) through intermediate
          switches to the Core using NetBox cable & interface data.
        </p>
      </div>

      {/* Controls */}
      <form onSubmit={handleSubmit} className="noc-card grid gap-3 p-4 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <label className="block text-[11px] uppercase tracking-wider text-slate-400">
            Quick Filter Devices
          </label>
          <input
            type="text"
            value={sourceSearch}
            onChange={(e) => setSourceSearch(e.target.value)}
            placeholder="Filter CCTV, PC, switch..."
            className="noc-input mt-1 w-full text-xs"
          />
        </div>

        <div className="lg:col-span-4">
          <label className="block text-[11px] uppercase tracking-wider text-slate-400">
            Source Device (Start)
          </label>
          <select
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
            className="noc-input mt-1 w-full font-mono text-xs"
          >
            <option value="">Select source device...</option>
            {filteredDevices.map((d) => (
              <option key={d.id} value={String(d.id)}>
                {d.name} {d.role_name ? `[${d.role_name}]` : ""}{" "}
                {d.primary_ip4 ? `· ${d.primary_ip4}` : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-[11px] uppercase tracking-wider text-slate-400">
            Target Device (Optional)
          </label>
          <select
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className="noc-input mt-1 w-full font-mono text-xs"
          >
            <option value="">Auto-trace upstream to Core</option>
            {devices.map((d) => (
              <option key={d.id} value={String(d.id)}>
                {d.name} {d.role_name ? `[${d.role_name}]` : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end lg:col-span-2">
          <button
            type="submit"
            disabled={!sourceId || loading}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
          >
            <GitBranch className="h-3.5 w-3.5" />
            {loading ? "Tracing..." : "Trace Path"}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-md border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Trace Result */}
      {trace && (
        <div className="space-y-4">
          {/* Summary Banner */}
          <div
            className={`noc-card flex flex-wrap items-center justify-between gap-3 p-4 ${
              trace.complete
                ? "border-emerald-500/40 bg-emerald-500/5"
                : "border-amber-500/40 bg-amber-500/5"
            }`}
          >
            <div className="flex items-center gap-3">
              {trace.complete ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
              ) : (
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />
              )}
              <div>
                <div className="text-sm font-medium text-slate-100">{trace.summary}</div>
                <div className="mt-0.5 font-mono text-xs text-slate-400">
                  Source: {trace.source_device.name}
                  {trace.target_device ? ` → Destination: ${trace.target_device.name}` : ""} ·{" "}
                  {trace.total_hops} segment{trace.total_hops === 1 ? "" : "s"}
                </div>
              </div>
            </div>

            <StatusPill status={trace.complete ? "confirmed" : "undocumented"} size="md" />
          </div>

          {/* Hop-by-Hop Visual Chain */}
          <div className="space-y-3">
            {/* Origin Card */}
            <div className="noc-card border-cyan-500/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-cyan-400">
                    Origin · {trace.source_device.tier}
                  </span>
                  <div className="mt-0.5 flex items-center gap-2">
                    <Link
                      to={`/devices/${trace.source_device.device_id}`}
                      className="font-mono text-base font-semibold text-cyan-300 hover:underline"
                    >
                      {trace.source_device.name}
                    </Link>
                    {trace.source_device.role_name && (
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                        {trace.source_device.role_name}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right font-mono text-xs text-slate-400">
                  <div>{trace.source_device.primary_ip4 || "No Primary IP"}</div>
                  <div className="text-[11px] text-slate-500">
                    {trace.source_device.device_type_model || trace.source_device.site_name}
                  </div>
                </div>
              </div>
            </div>

            {trace.segments.map((seg) => {
              const confirmed = seg.status === "confirmed";
              return (
                <div key={seg.hop_index} className="space-y-3">
                  {/* Link Connector */}
                  <div className="flex items-stretch gap-3 pl-6">
                    <div
                      className={`flex flex-col items-center ${
                        confirmed ? "text-emerald-400" : "text-amber-400"
                      }`}
                    >
                      <div
                        className={`w-0.5 flex-1 ${
                          confirmed
                            ? "bg-emerald-500/60"
                            : "border-l-2 border-dashed border-amber-500/60"
                        }`}
                      />
                      <ArrowDown className="my-1 h-4 w-4 shrink-0" />
                      <div
                        className={`w-0.5 flex-1 ${
                          confirmed
                            ? "bg-emerald-500/60"
                            : "border-l-2 border-dashed border-amber-500/60"
                        }`}
                      />
                    </div>

                    <div
                      className={`flex-1 rounded-md border p-3 text-xs ${
                        confirmed
                          ? "border-emerald-500/30 bg-emerald-950/20"
                          : "border-dashed border-amber-500/40 bg-amber-950/20"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-mono">
                          {confirmed ? (
                            <Cable className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <HelpCircle className="h-3.5 w-3.5 text-amber-400" />
                          )}
                          <span className="font-semibold text-slate-200">
                            Hop {seg.hop_index}
                          </span>
                          {confirmed && (
                            <span className="text-slate-300">
                              {seg.from_interface} → {seg.to_interface}
                            </span>
                          )}
                        </div>
                        <StatusPill status={seg.status} />
                      </div>

                      {confirmed ? (
                        <div className="mt-1.5 space-y-1 font-mono text-[11px] text-slate-400">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                            <span>
                              Cable #{seg.cable_id}
                              {seg.cable_label ? ` (${seg.cable_label})` : ""}
                            </span>
                            {seg.cable_type && <span>Type: {seg.cable_type}</span>}
                            {seg.vlans.length > 0 && (
                              <span className="text-amber-300">
                                VLANs: {seg.vlans.join(", ")}
                              </span>
                            )}
                          </div>
                          {seg.note && seg.note.includes("Bottleneck") && (
                            <div className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-rose-200">
                              {seg.note}
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-xs text-amber-200/90">{seg.note}</p>
                      )}
                    </div>
                  </div>

                  {/* Destination Node Card */}
                  {seg.to_node && (
                    <div
                      className={`noc-card p-4 ${
                        seg.to_node.tier === "core" ? "border-emerald-500/50" : ""
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
                            Hop {seg.hop_index} Node · {seg.to_node.tier}
                          </span>
                          <div className="mt-0.5 flex items-center gap-2">
                            {seg.to_node.device_id ? (
                              <Link
                                to={`/devices/${seg.to_node.device_id}`}
                                className="font-mono text-base font-semibold text-emerald-300 hover:underline"
                              >
                                {seg.to_node.name}
                              </Link>
                            ) : (
                              <span className="font-mono text-base font-semibold text-slate-200">
                                {seg.to_node.name}
                              </span>
                            )}
                            {seg.to_node.role_name && (
                              <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                                {seg.to_node.role_name}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right font-mono text-xs text-slate-400">
                          <div>{seg.to_node.primary_ip4 || "No Primary IP"}</div>
                          <div className="text-[11px] text-slate-500">
                            {seg.to_node.device_type_model || seg.to_node.site_name}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
