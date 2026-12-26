import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  GitBranch,
  Search,
} from "lucide-react";
import { api } from "../api/client";
import type { BulkPingItem, BulkPingResponse, DeviceFilters, DeviceSummary } from "../types";
import { StatusPill } from "../components/StatusPill";

type ResultFilter = "all" | "online" | "offline" | "drift" | "no_ip";

export function BulkPingPage() {
  const [filters, setFilters] = useState<DeviceFilters>({ sites: [], roles: [], statuses: [] });
  const [devices, setDevices] = useState<DeviceSummary[]>([]);
  const [query, setQuery] = useState("");
  const [siteId, setSiteId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [onlyWithIp, setOnlyWithIp] = useState(true);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sweep, setSweep] = useState<BulkPingResponse | null>(null);
  const [resultFilter, setResultFilter] = useState<ResultFilter>("all");

  useEffect(() => {
    api.getDeviceFilters().then(setFilters).catch(() => {});
  }, []);

  useEffect(() => {
    api
      .getDevices({
        q: query || undefined,
        site_id: siteId || undefined,
        role_id: roleId || undefined,
      })
      .then(setDevices)
      .catch((err: Error) => setError(err.message));
  }, [query, siteId, roleId]);

  const targetDevices = useMemo(() => {
    const list = onlyWithIp ? devices.filter((d) => Boolean(d.primary_ip4)) : devices;
    return list.slice(0, 200);
  }, [devices, onlyWithIp]);

  const handleRunSweep = async () => {
    if (targetDevices.length === 0) return;
    setRunning(true);
    setError(null);
    try {
      const ids = targetDevices.map((d) => d.id);
      const res = await api.runBulkPing(ids, 2, 1);
      setSweep(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk ping sweep failed");
    } finally {
      setRunning(false);
    }
  };

  const visibleResults = useMemo(() => {
    if (!sweep) return [];
    return sweep.results.filter((r: BulkPingItem) => {
      if (resultFilter === "online") return r.state === "online";
      if (resultFilter === "offline") return r.state === "offline";
      if (resultFilter === "no_ip") return r.state === "no_ip";
      if (resultFilter === "drift") return Boolean(r.drift);
      return true;
    });
  }, [sweep, resultFilter]);

  const handleExportCsv = () => {
    if (!sweep) return;
    const header = "device_id,name,role,site,location,netbox_status,ip,live_state,avg_rtt_ms,loss_pct,drift\n";
    const lines = sweep.results.map((r) =>
      [
        r.device_id,
        `"${r.name.replace(/"/g, '""')}"`,
        `"${r.role_name}"`,
        `"${r.site_name}"`,
        `"${r.location_name}"`,
        r.netbox_status,
        r.ip,
        r.state,
        r.avg_rtt_ms ?? "",
        r.packet_loss_pct ?? "",
        r.drift,
      ].join(",")
    );
    const blob = new Blob([header + lines.join("\n") + "\n"], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pacer_bulk_ping_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-emerald-400" />
            <h1 className="text-xl font-semibold tracking-tight text-slate-100">
              Bulk Ping & Reachability Sweep
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Test live ICMP reachability across up to 200 devices concurrently from{" "}
            <code className="font-mono text-cyan-300">pacer-server</code> and spot NetBox status drift.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {sweep && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-noc-surface px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/40"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              Export CSV
            </button>
          )}
          <button
            type="button"
            disabled={running || targetDevices.length === 0}
            onClick={handleRunSweep}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/20 px-4 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
          >
            <Activity className={`h-3.5 w-3.5 ${running ? "animate-pulse" : ""}`} />
            {running ? "Sweeping..." : `Run Bulk Ping (${targetDevices.length} devices)`}
          </button>
        </div>
      </div>

      {/* Target Filter Bar */}
      <div className="noc-card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter subnet (10.10.20.), role, name..."
            className="noc-input w-full !pl-9 py-1.5 text-xs"
          />
        </div>

        <select
          value={siteId}
          onChange={(e) => setSiteId(e.target.value)}
          className="noc-input py-1.5 text-xs"
        >
          <option value="">All Sites</option>
          {filters.sites.map((s) => (
            <option key={s.id} value={String(s.id)}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={roleId}
          onChange={(e) => setRoleId(e.target.value)}
          className="noc-input py-1.5 text-xs"
        >
          <option value="">All Roles (Switches, CCTV, Servers, Printers...)</option>
          {filters.roles.map((r) => (
            <option key={r.id} value={String(r.id)}>
              {r.name}
            </option>
          ))}
        </select>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={onlyWithIp}
            onChange={(e) => setOnlyWithIp(e.target.checked)}
          />
          <span>Only devices with Primary IPv4 ({targetDevices.length} queued)</span>
        </label>
      </div>

      {error && (
        <div className="noc-card border-rose-500/40 p-3 text-xs text-rose-200">{error}</div>
      )}

      {sweep && (
        <div className="space-y-4">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <button
              type="button"
              onClick={() => setResultFilter("all")}
              className={`noc-card p-3 text-left ${resultFilter === "all" ? "border-cyan-500/50" : ""}`}
            >
              <div className="text-[11px] uppercase text-slate-400">Tested</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-slate-100">
                {sweep.summary.total}
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                in {(sweep.duration_ms / 1000).toFixed(1)}s
              </div>
            </button>

            <button
              type="button"
              onClick={() => setResultFilter("online")}
              className={`noc-card p-3 text-left ${resultFilter === "online" ? "border-emerald-500/60" : ""}`}
            >
              <div className="text-[11px] uppercase text-emerald-400">Online</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-emerald-300">
                {sweep.summary.online}
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                Avg RTT: {sweep.summary.overall_avg_rtt_ms ?? "—"} ms
              </div>
            </button>

            <button
              type="button"
              onClick={() => setResultFilter("offline")}
              className={`noc-card p-3 text-left ${resultFilter === "offline" ? "border-rose-500/60" : ""}`}
            >
              <div className="text-[11px] uppercase text-rose-400">Unreachable</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-rose-300">
                {sweep.summary.offline}
              </div>
              <div className="font-mono text-[10px] text-slate-500">100% packet loss</div>
            </button>

            <button
              type="button"
              onClick={() => setResultFilter("drift")}
              className={`noc-card p-3 text-left ${resultFilter === "drift" ? "border-amber-500/60" : ""}`}
            >
              <div className="text-[11px] uppercase text-amber-400">NetBox Drift</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-amber-300">
                {sweep.summary.drift_count}
              </div>
              <div className="font-mono text-[10px] text-slate-500">Status mismatch</div>
            </button>

            <button
              type="button"
              onClick={() => setResultFilter("no_ip")}
              className={`noc-card p-3 text-left ${resultFilter === "no_ip" ? "border-slate-500" : ""}`}
            >
              <div className="text-[11px] uppercase text-slate-400">No IP</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-slate-300">
                {sweep.summary.no_ip}
              </div>
              <div className="font-mono text-[10px] text-slate-500">Unassigned in NetBox</div>
            </button>
          </div>

          {/* Results Table */}
          <div className="noc-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-noc-elevated font-mono text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Live State</th>
                    <th className="px-4 py-2.5">Device</th>
                    <th className="px-4 py-2.5">Role / Location</th>
                    <th className="px-4 py-2.5">IPv4</th>
                    <th className="px-4 py-2.5">RTT / Loss</th>
                    <th className="px-4 py-2.5">NetBox vs Reality</th>
                    <th className="px-4 py-2.5 text-right">Trace</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {visibleResults.map((r) => (
                    <tr key={r.device_id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5">
                        {r.state === "online" ? (
                          <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            ONLINE
                          </span>
                        ) : r.state === "offline" ? (
                          <span className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] text-rose-300">
                            <AlertTriangle className="h-3 w-3" />
                            DOWN
                          </span>
                        ) : (
                          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-400">
                            NO IP
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-medium text-cyan-300">
                        <Link to={`/devices/${r.device_id}`} className="hover:underline">
                          {r.name}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">
                        {r.role_name} ·{" "}
                        <span className="text-slate-400">{r.location_name || r.site_name}</span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-200">{r.ip || "—"}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-300">
                        {r.avg_rtt_ms != null ? `${r.avg_rtt_ms} ms` : "—"}
                        {r.packet_loss_pct != null && r.packet_loss_pct > 0 ? (
                          <span className="ml-1.5 text-rose-300">({r.packet_loss_pct}% loss)</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <StatusPill status={r.netbox_status} />
                          {r.drift && (
                            <span className="font-mono text-[11px] text-amber-300">
                              ⚠ {r.drift.replace(/_/g, " ")}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Link
                          to={`/path-trace?source=${r.device_id}`}
                          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-[11px] text-slate-200 hover:border-cyan-500/40"
                        >
                          <GitBranch className="h-3 w-3" />
                          Trace
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
