import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Cable,
  CheckCircle2,
  GitBranch,
  Printer,
  RefreshCw,
  Server,
  ShieldCheck,
  Upload,
  Zap,
} from "lucide-react";
import { api } from "../api/client";
import type { AuditReport, NetBoxPushResult } from "../types";

type AuditTab = "bottlenecks" | "cables" | "devices" | "interfaces";

export function AuditStudioPage() {
  const [report, setReport] = useState<AuditReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<AuditTab>("bottlenecks");

  // Human-approved NetBox Write-Back state
  const [writeToken, setWriteToken] = useState("");
  const [selectedCables, setSelectedCables] = useState<Set<number>>(new Set());
  const [cableLabelEdits, setCableLabelEdits] = useState<Record<number, string>>({});

  const [selectedDevices, setSelectedDevices] = useState<Set<number>>(new Set());
  const [deviceNameEdits, setDeviceNameEdits] = useState<Record<number, string>>({});

  const [selectedIfaces, setSelectedIfaces] = useState<Set<number>>(new Set());
  const [pushing, setPushing] = useState(false);
  const [pushResult, setPushResult] = useState<NetBoxPushResult | null>(null);

  const loadReport = () => {
    setLoading(true);
    setError(null);
    api
      .getAuditReport()
      .then((res) => {
        setReport(res);
        const cEdits: Record<number, string> = {};
        for (const c of res.cable_hygiene) {
          cEdits[c.id] = c.suggested_label;
        }
        setCableLabelEdits(cEdits);

        const dEdits: Record<number, string> = {};
        for (const d of res.device_hygiene) {
          dEdits[d.device_id] = d.suggested_name;
        }
        setDeviceNameEdits(dEdits);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadReport();
  }, []);

  const toggleCable = (id: number) => {
    setSelectedCables((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleDevice = (id: number) => {
    setSelectedDevices((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleIface = (id: number) => {
    setSelectedIfaces((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const totalApprovedCount =
    selectedCables.size + selectedDevices.size + selectedIfaces.size;

  const handlePushApproved = async () => {
    if (!report || totalApprovedCount === 0) return;
    setPushing(true);
    setError(null);
    setPushResult(null);

    try {
      const cable_updates = report.cable_hygiene
        .filter((c) => selectedCables.has(c.id))
        .map((c) => ({
          cable_id: c.id,
          label: (cableLabelEdits[c.id] || c.suggested_label).trim(),
          color: c.suggested_color_hex,
        }));

      const device_updates = report.device_hygiene
        .filter((d) => selectedDevices.has(d.device_id))
        .map((d) => ({
          device_id: d.device_id,
          name: (deviceNameEdits[d.device_id] || d.suggested_name).trim(),
        }));

      const interface_updates = report.interface_hygiene
        .filter((inf) => selectedIfaces.has(inf.interface_id))
        .map((inf) => ({
          interface_id: inf.interface_id,
          name: inf.suggested_name,
          description: inf.suggested_description,
        }));

      const res = await api.pushToNetBox({
        write_token: writeToken.trim() || undefined,
        cable_updates,
        device_updates,
        interface_updates,
        auto_resync: true,
      });
      setPushResult(res);
      setSelectedCables(new Set());
      setSelectedDevices(new Set());
      setSelectedIfaces(new Set());
      loadReport();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to push updates to NetBox");
    } finally {
      setPushing(false);
    }
  };

  if (loading && !report) {
    return <div className="text-xs text-slate-400">Running Hygiene & 1G Bottleneck Audit...</div>;
  }

  const sum = report?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-cyan-400" />
            <h1 className="text-xl font-semibold tracking-tight text-slate-100">
              Hygiene, 1G Bottleneck Audit & NetBox Write-Back
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Compare NetBox against Pacer NOC naming standards &amp; 1G Workstation targets. Review and push
            human-approved fixes directly to NetBox (non-destructive PATCH only).
          </p>
        </div>

        <button
          type="button"
          onClick={loadReport}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-noc-surface px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/40"
        >
          <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
          Re-Run Audit
        </button>
      </div>

      {error && (
        <div className="noc-card border-rose-500/40 p-3 text-xs text-rose-200">{error}</div>
      )}

      {pushResult && (
        <div className="noc-card border-emerald-500/40 bg-emerald-500/5 p-4 text-xs space-y-2">
          <div className="flex items-center gap-2 font-semibold text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            NetBox Update Completed: {pushResult.applied} applied · {pushResult.failed} failed
            {pushResult.auto_resynced && " · Pacer PostgreSQL cache re-synced!"}
          </div>
          {pushResult.errors.length > 0 && (
            <div className="max-h-32 overflow-auto rounded bg-slate-950 p-2 font-mono text-[11px] text-rose-300">
              {pushResult.errors.map((e, i) => (
                <div key={i}>
                  [{e.type} #{e.id}] HTTP {e.status}: {e.error}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* KPI Summary Cards */}
      {sum && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setTab("bottlenecks")}
            className={`noc-card p-3.5 text-left ${tab === "bottlenecks" ? "border-amber-500/60" : ""}`}
          >
            <div className="flex items-center justify-between text-[11px] uppercase text-amber-400">
              <span>PCs Blocked From 1G</span>
              <Zap className="h-4 w-4" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-amber-300">
              {sum.pc_1g_bottlenecks}
            </div>
            <div className="text-[11px] text-slate-400">
              {sum.daisy_chains_total} total IPP / 100M chains
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab("cables")}
            className={`noc-card p-3.5 text-left ${tab === "cables" ? "border-cyan-500/60" : ""}`}
          >
            <div className="flex items-center justify-between text-[11px] uppercase text-cyan-400">
              <span>Unlabeled Cables</span>
              <Cable className="h-4 w-4" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-100">
              {sum.unlabeled_cables}{" "}
              <span className="text-sm text-slate-500">/ {sum.total_cables}</span>
            </div>
            <div className="text-[11px] text-slate-400">
              {sum.labeled_cables} labeled in NetBox
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab("devices")}
            className={`noc-card p-3.5 text-left ${tab === "devices" ? "border-violet-500/60" : ""}`}
          >
            <div className="flex items-center justify-between text-[11px] uppercase text-violet-400">
              <span>Devices w/ Gaps</span>
              <Server className="h-4 w-4" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-100">
              {sum.devices_with_gaps}{" "}
              <span className="text-sm text-slate-500">/ {sum.total_devices}</span>
            </div>
            <div className="text-[11px] text-slate-400">
              {sum.compliant_devices} 100% compliant
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab("interfaces")}
            className={`noc-card p-3.5 text-left ${tab === "interfaces" ? "border-emerald-500/60" : ""}`}
          >
            <div className="flex items-center justify-between text-[11px] uppercase text-emerald-400">
              <span>Port Name Cleanup</span>
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-100">
              {sum.interface_gaps}
            </div>
            <div className="text-[11px] text-slate-400">Embedded link descriptions</div>
          </button>
        </div>
      )}

      {/* Human-Approved NetBox Write-Back Bar */}
      <div className="noc-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-200">
            Approved Queue: <strong className="font-mono text-cyan-300">{totalApprovedCount}</strong>{" "}
            change{totalApprovedCount === 1 ? "" : "s"}
          </span>
          <span className="text-slate-500">
            (Cables: {selectedCables.size} · Devices: {selectedDevices.size} · Ports:{" "}
            {selectedIfaces.size})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            value={writeToken}
            onChange={(e) => setWriteToken(e.target.value)}
            placeholder="NetBox Write Token (if read-only in .env)"
            className="noc-input w-72 py-1.5 font-mono text-xs"
          />
          <button
            type="button"
            disabled={pushing || totalApprovedCount === 0}
            onClick={handlePushApproved}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/20 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {pushing
              ? "Writing to NetBox..."
              : `Push Approved (${totalApprovedCount}) to NetBox & Sync`}
          </button>
        </div>
      </div>

      {/* Tab 1: 1G PC Bottlenecks & IPP Daisy Chains */}
      {tab === "bottlenecks" && report && (
        <div className="noc-card overflow-hidden">
          <div className="border-b border-slate-800 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-amber-300">
            1G Workstation Bottlenecks & IP Phone Daisy-Chains ({report.bottlenecks_1g.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-noc-elevated font-mono text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Workstation / Endpoint</th>
                  <th className="px-4 py-2.5">Chain Topology</th>
                  <th className="px-4 py-2.5">Passthrough Phone</th>
                  <th className="px-4 py-2.5">Upstream Switch Port</th>
                  <th className="px-4 py-2.5">Max Speed</th>
                  <th className="px-4 py-2.5">1G Remediation</th>
                  <th className="px-4 py-2.5 text-right">Trace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {report.bottlenecks_1g.map((b, i) => (
                  <tr key={`${b.endpoint_id}-${i}`} className="hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono">
                      <Link
                        to={`/devices/${b.endpoint_id}`}
                        className="font-semibold text-cyan-300 hover:underline"
                      >
                        {b.endpoint_name}
                      </Link>
                      <div className="text-[11px] text-slate-400">
                        {b.location_name || b.site_name}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-200">
                      {b.chain_type}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {b.via_device_id ? (
                        <Link
                          to={`/devices/${b.via_device_id}`}
                          className="text-amber-300 hover:underline"
                        >
                          {b.via_device_name}
                        </Link>
                      ) : (
                        <span>{b.via_device_name}</span>
                      )}
                      {b.via_device_model && (
                        <div className="text-[10px] text-slate-400">{b.via_device_model}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-200">
                      {b.switch_id ? (
                        <Link
                          to={`/devices/${b.switch_id}`}
                          className="text-emerald-300 hover:underline"
                        >
                          {b.switch_name} [{b.switch_port}]
                        </Link>
                      ) : (
                        <span>
                          {b.switch_name} {b.switch_port ? `[${b.switch_port}]` : ""}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {b.blocks_1g ? (
                        <span className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-300">
                          {b.max_speed_mbps} Mbps
                        </span>
                      ) : (
                        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                          {b.max_speed_mbps} Mbps
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{b.remediation}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        to={`/path-trace?source=${b.endpoint_id}`}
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
      )}

      {/* Tab 2: Cable Label Proposals -> NetBox */}
      {tab === "cables" && report && (
        <div className="noc-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 text-xs">
            <span className="font-semibold uppercase tracking-wider text-cyan-300">
              Standard Cable Labels Ready for Approval ({report.cable_hygiene.length})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setSelectedCables(new Set(report.cable_hygiene.map((c) => c.id)))
                }
                className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 hover:border-cyan-500/40"
              >
                Approve All ({report.cable_hygiene.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedCables(new Set())}
                className="rounded border border-slate-800 bg-noc-bg px-2.5 py-1 text-slate-400"
              >
                Clear
              </button>
              <Link
                to="/labels?mode=cables"
                className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-emerald-200"
              >
                <Printer className="h-3 w-3" />
                Open in Label Studio
              </Link>
            </div>
          </div>

          <div className="max-h-[540px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-800 bg-noc-elevated font-mono text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="w-8 px-3 py-2" />
                  <th className="px-3 py-2">Cable #</th>
                  <th className="px-3 py-2">Proposed Standard Label</th>
                  <th className="px-3 py-2">Class & Jacket</th>
                  <th className="px-3 py-2">Side A (Upstream)</th>
                  <th className="px-3 py-2">Side B (Downstream)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {report.cable_hygiene.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-800/40">
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selectedCables.has(c.id)}
                        onChange={() => toggleCable(c.id)}
                      />
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-400">#{c.id}</td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={cableLabelEdits[c.id] ?? c.suggested_label}
                        onChange={(e) =>
                          setCableLabelEdits((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                        className="noc-input w-36 py-1 font-mono text-xs text-cyan-200"
                      />
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-300">
                      {c.cable_class} · <span className="text-slate-400">{c.jacket_color}</span>
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-200">
                      {c.side_a_device} [{c.side_a_port}]
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-300">
                      {c.side_b_device} [{c.side_b_port}]
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Device Naming & Data Hygiene */}
      {tab === "devices" && report && (
        <div className="noc-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 text-xs">
            <span className="font-semibold uppercase tracking-wider text-violet-300">
              Devices With Naming or Inventory Gaps ({report.device_hygiene.length})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedDevices(new Set())}
                className="rounded border border-slate-800 bg-noc-bg px-2.5 py-1 text-slate-400"
              >
                Clear Selection
              </button>
            </div>
          </div>

          <div className="max-h-[540px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-800 bg-noc-elevated font-mono text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="w-8 px-3 py-2" />
                  <th className="px-3 py-2">Current Name</th>
                  <th className="px-3 py-2">Proposed Standard Hostname</th>
                  <th className="px-3 py-2">Role / Location</th>
                  <th className="px-3 py-2">Audit Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {report.device_hygiene.map((d) => (
                  <tr key={d.device_id} className="hover:bg-slate-800/40">
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selectedDevices.has(d.device_id)}
                        onChange={() => toggleDevice(d.device_id)}
                      />
                    </td>
                    <td className="px-3 py-2 font-mono">
                      <Link
                        to={`/devices/${d.device_id}`}
                        className="text-cyan-300 hover:underline"
                      >
                        {d.current_name}
                      </Link>
                      {d.primary_ip4 && (
                        <div className="text-[10px] text-slate-500">{d.primary_ip4}</div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={deviceNameEdits[d.device_id] ?? d.suggested_name}
                        onChange={(e) =>
                          setDeviceNameEdits((prev) => ({
                            ...prev,
                            [d.device_id]: e.target.value,
                          }))
                        }
                        className="noc-input w-44 py-1 font-mono text-xs text-emerald-200"
                      />
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {d.role_name} ·{" "}
                      <span className="text-slate-400">{d.location_name || "No Location"}</span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {d.flags.map((f) => (
                          <span
                            key={f}
                            className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-200"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Interface Port Naming Hygiene */}
      {tab === "interfaces" && report && (
        <div className="noc-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 text-xs">
            <span className="font-semibold uppercase tracking-wider text-emerald-300">
              Non-Standard Interface Names ({report.interface_hygiene.length})
            </span>
            <button
              type="button"
              onClick={() =>
                setSelectedIfaces(new Set(report.interface_hygiene.map((i) => i.interface_id)))
              }
              className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 hover:border-cyan-500/40"
            >
              Approve All ({report.interface_hygiene.length})
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-noc-elevated font-mono text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="w-8 px-3 py-2" />
                  <th className="px-3 py-2">Device</th>
                  <th className="px-3 py-2">Current Port Name</th>
                  <th className="px-3 py-2">Clean Physical Name</th>
                  <th className="px-3 py-2">Moved to Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {report.interface_hygiene.map((inf) => (
                  <tr key={inf.interface_id} className="hover:bg-slate-800/40">
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selectedIfaces.has(inf.interface_id)}
                        onChange={() => toggleIface(inf.interface_id)}
                      />
                    </td>
                    <td className="px-3 py-2 font-mono text-cyan-300">{inf.device_name}</td>
                    <td className="px-3 py-2 font-mono text-rose-300">{inf.current_name}</td>
                    <td className="px-3 py-2 font-mono font-semibold text-emerald-300">
                      {inf.suggested_name}
                    </td>
                    <td className="px-3 py-2 text-slate-300">{inf.suggested_description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
