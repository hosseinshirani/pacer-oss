import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Building2,
  Cable,
  Cpu,
  Globe,
  Layers,
  Network,
  RefreshCw,
  Server,
} from "lucide-react";
import { api, formatRelativeTime } from "../api/client";
import type { OverviewData } from "../types";
import { StatusPill } from "../components/StatusPill";

export function OverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    api
      .getOverview()
      .then(setData)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleQuickSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      await api.runSync();
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  if (loading && !data) {
    return <div className="text-sm text-slate-400">Loading Pacer overview...</div>;
  }

  const kpis = data?.kpis;
  const sync = data?.sync_status;

  const cards = [
    { label: "Total Devices", value: kpis?.devices ?? 0, icon: Server, accent: "text-cyan-400" },
    { label: "Switches & Core", value: kpis?.switches ?? 0, icon: Cpu, accent: "text-emerald-400" },
    { label: "Interfaces", value: kpis?.interfaces ?? 0, icon: Network, accent: "text-sky-400" },
    { label: "IP Addresses", value: kpis?.ip_addresses ?? 0, icon: Globe, accent: "text-violet-400" },
    { label: "VLANs", value: kpis?.vlans ?? 0, icon: Layers, accent: "text-amber-400" },
    { label: "Sites", value: kpis?.sites ?? 0, icon: Building2, accent: "text-rose-400" },
    { label: "Cables", value: kpis?.cables ?? 0, icon: Cable, accent: "text-teal-400" },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Network Operations Overview
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Local PostgreSQL cache synced from NetBox v4.7.5 (Read-Only)
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            to="/path-trace"
            className="rounded-md border border-slate-700 bg-noc-surface px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
          >
            Open Path Trace
          </Link>
          <button
            type="button"
            disabled={syncing || sync?.is_syncing}
            onClick={handleQuickSync}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Sync NetBox Now"}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
        {cards.map(({ label, value, icon: Icon, accent }) => (
          <div key={label} className="noc-card p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                {label}
              </span>
              <Icon className={`h-4 w-4 ${accent}`} />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold text-slate-100">
              {value.toLocaleString()}
            </div>
          </div>
        ))}
      </div>

      {/* Sync Health + Breakdowns */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* NetBox Sync Health */}
        <div className="noc-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              NetBox Sync Health
            </h2>
            <StatusPill
              status={
                sync?.is_syncing
                  ? "running"
                  : sync?.last_attempt?.status ?? "planned"
              }
            />
          </div>

          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Source URL</dt>
              <dd className="truncate font-mono text-slate-200">
                {sync?.netbox_url || "Not configured"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Last Successful Sync</dt>
              <dd className="font-mono text-slate-200">
                {formatRelativeTime(sync?.last_success_at)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Last Duration</dt>
              <dd className="font-mono text-slate-200">
                {sync?.last_attempt?.duration_ms != null
                  ? `${(sync.last_attempt.duration_ms / 1000).toFixed(2)}s`
                  : "—"}
              </dd>
            </div>
          </dl>

          {sync?.last_attempt?.error_message && (
            <div className="rounded border border-rose-500/30 bg-rose-500/10 p-2.5 font-mono text-[11px] text-rose-200">
              {sync.last_attempt.error_message}
            </div>
          )}

          <Link
            to="/sync"
            className="inline-block text-xs font-medium text-cyan-400 hover:text-cyan-300"
          >
            View sync logs & test connection →
          </Link>
        </div>

        {/* Devices by Site */}
        <div className="noc-card p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Devices by Site
          </h2>
          <div className="mt-3 space-y-2">
            {(data?.sites_breakdown ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">No synced sites yet. Run a NetBox sync.</p>
            ) : (
              data!.sites_breakdown.map((item) => {
                const pct = Math.max(
                  6,
                  Math.round((item.count / Math.max(kpis?.devices || 1, 1)) * 100)
                );
                return (
                  <div key={item.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="truncate text-slate-200">{item.label}</span>
                      <span className="font-mono text-slate-400">{item.count}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full rounded-full bg-cyan-500/80" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Devices by Role */}
        <div className="noc-card p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Devices by Role
          </h2>
          <div className="mt-3 space-y-2">
            {(data?.roles_breakdown ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">No synced device roles yet.</p>
            ) : (
              data!.roles_breakdown.map((item) => (
                <div key={item.label} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 truncate text-slate-200">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: `#${(item.color || "64748b").replace("#", "")}` }}
                    />
                    {item.label}
                  </span>
                  <span className="font-mono text-slate-400">{item.count}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Inventory Preview Table */}
      <div className="noc-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800/90 px-4 py-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Synced Inventory Snapshot
          </h2>
          <Link to="/devices" className="text-xs font-medium text-cyan-400 hover:text-cyan-300">
            Browse all devices →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-noc-elevated/50 font-mono text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Device</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Model</th>
                <th className="px-4 py-2.5">Site</th>
                <th className="px-4 py-2.5">Primary IP</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(data?.recent_devices ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Database cache is empty. Configure <code className="font-mono">.env</code> and run{" "}
                    <Link to="/sync" className="text-cyan-400 underline">
                      NetBox Sync
                    </Link>
                    .
                  </td>
                </tr>
              ) : (
                data!.recent_devices.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-medium">
                      <Link
                        to={`/devices/${d.id}`}
                        className="font-mono text-cyan-300 hover:underline"
                      >
                        {d.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{d.role_name || "—"}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-300">
                      {d.device_type_model || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{d.site_name || "—"}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-200">
                      {d.primary_ip4 || "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusPill status={d.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
