import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  Route,
  ExternalLink,
  GitBranch,
  Layers,
  Network,
  QrCode,
  Save,
  StickyNote,
  Terminal,
} from "lucide-react";
import { api, formatSpeed } from "../api/client";
import type { DeviceDetail } from "../types";
import { StatusPill } from "../components/StatusPill";
import { SwitchPortStrip } from "../components/SwitchPortStrip";
import { NetworkToolsModal, type ToolMode } from "../components/NetworkToolsModal";
import { CliVerifyModal } from "../components/CliVerifyModal";

export function DeviceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [device, setDevice] = useState<DeviceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pacerNotes, setPacerNotes] = useState("");
  const [pacerTagsInput, setPacerTagsInput] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [toolModal, setToolModal] = useState<{ open: boolean; mode: ToolMode }>({ open: false, mode: "ping" });
  const [cliModalOpen, setCliModalOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    api
      .getDeviceDetail(id)
      .then((d) => {
        setDevice(d);
        setPacerNotes(d.pacer_notes || "");
        setPacerTagsInput((d.pacer_tags || []).join(", "));
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!device) return;
    setSavingMeta(true);
    setSavedNotice(false);
    try {
      const tags = pacerTagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      await api.updateDeviceMetadata(device.id, pacerNotes, tags);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSavingMeta(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-slate-400">Loading device inspector...</div>;
  }

  if (error || !device) {
    return (
      <div className="space-y-3">
        <Link to="/devices" className="inline-flex items-center gap-1.5 text-xs text-cyan-400">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Devices
        </Link>
        <div className="noc-card p-6 text-sm text-rose-300">{error || "Device not found."}</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb + Title */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/devices"
            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-cyan-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Devices & Switches
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-semibold text-slate-100">{device.name}</h1>
            <StatusPill status={device.status} size="md" />
            {device.role_name && (
              <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs text-slate-200">
                {device.role_name}
              </span>
            )}
          </div>
          <p className="mt-1 font-mono text-xs text-slate-400">
            {[device.manufacturer_name, device.device_type_model, device.platform_name]
              .filter(Boolean)
              .join(" · ") || "Hardware model unspecified"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {device.primary_ip4 && (
            <>
              <button
                type="button"
                onClick={() => setToolModal({ open: true, mode: "ping" })}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
              >
                <Activity className="h-3.5 w-3.5" />
                Ping
              </button>
              <button
                type="button"
                onClick={() => setToolModal({ open: true, mode: "traceroute" })}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
              >
                <Route className="h-3.5 w-3.5" />
                Traceroute
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setCliModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
          >
            <Terminal className="h-3.5 w-3.5" />
            CLI Verify
          </button>
          <Link
            to={`/labels?mode=devices&device=${device.id}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-teal-500/40 bg-teal-500/15 px-3 py-1.5 text-xs font-medium text-teal-200 hover:bg-teal-500/25"
          >
            <QrCode className="h-3.5 w-3.5" />
            QR & Print Label
          </Link>
          <Link
            to={`/labels?mode=devices&device=${device.id}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-teal-500/40 bg-teal-500/15 px-3 py-1.5 text-xs font-medium text-teal-200 hover:bg-teal-500/25"
          >
            <QrCode className="h-3.5 w-3.5" />
            QR & Label
          </Link>
          <Link
            to={`/path-trace?source=${device.id}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
          >
            <GitBranch className="h-3.5 w-3.5" />
            Trace Path Upstream
          </Link>
          {device.netbox_url && (
            <a
              href={device.netbox_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-noc-surface px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-600"
            >
              NetBox
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Metadata + VLANs + Neighbors */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Device Metadata */}
        <div className="noc-card p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Inventory Metadata
          </h2>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Primary IPv4</dt>
              <dd className="font-mono text-cyan-300">{device.primary_ip4 || "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Site / Location</dt>
              <dd className="text-right text-slate-200">
                {[device.site_name, device.location_name].filter(Boolean).join(" / ") || "—"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Rack / Position</dt>
              <dd className="font-mono text-slate-200">
                {[device.rack_name, device.rack_position].filter(Boolean).join(" · ") || "—"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Serial Number</dt>
              <dd className="font-mono text-slate-200">{device.serial || "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Asset Tag</dt>
              <dd className="font-mono text-slate-200">{device.asset_tag || "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Ports Patched</dt>
              <dd className="font-mono text-slate-200">
                {device.connected_interface_count} / {device.interface_count}
              </dd>
            </div>
          </dl>
        </div>

        {/* VLANs on Device */}
        <div className="noc-card p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Layers className="h-3.5 w-3.5 text-amber-400" />
            Assigned VLANs ({device.vlans.length})
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {device.vlans.length === 0 ? (
              <span className="text-xs text-slate-500">No VLANs assigned on interfaces.</span>
            ) : (
              device.vlans.map((v) => (
                <span
                  key={v.id}
                  className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 font-mono text-[11px] text-amber-200"
                >
                  {v.vid} · {v.name}
                </span>
              ))
            )}
          </div>
        </div>

        {/* Connected Neighbors */}
        <div className="noc-card p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Network className="h-3.5 w-3.5 text-emerald-400" />
            Connected Neighbors ({device.neighbors.length})
          </div>
          <div className="mt-3 max-h-44 space-y-2 overflow-y-auto pr-1">
            {device.neighbors.length === 0 ? (
              <span className="text-xs text-slate-500">No cabled neighbors in NetBox.</span>
            ) : (
              device.neighbors.map((n, idx) => (
                <div
                  key={`${n.cable_id}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-noc-bg/70 px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    {n.device_id ? (
                      <Link
                        to={`/devices/${n.device_id}`}
                        className="block truncate font-mono font-medium text-emerald-300 hover:underline"
                      >
                        {n.device_name}
                      </Link>
                    ) : (
                      <span className="block truncate font-mono text-slate-200">
                        {n.device_name}
                      </span>
                    )}
                    <div className="truncate font-mono text-[10px] text-slate-400">
                      {n.local_interface} ↔ {n.remote_interface}
                    </div>
                  </div>
                  {n.device_role && (
                    <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {n.device_role}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Visual Switch Port Strip */}
      <SwitchPortStrip interfaces={device.interfaces} deviceId={device.id} />

      {/* Full Interfaces Table */}
      <div className="noc-card overflow-hidden">
        <div className="border-b border-slate-800/90 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-300">
          All Interfaces ({device.interfaces.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-noc-elevated/60 font-mono text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-2">Interface</th>
                <th className="px-4 py-2">Type / Speed</th>
                <th className="px-4 py-2">VLAN</th>
                <th className="px-4 py-2">MAC / IP</th>
                <th className="px-4 py-2">Connected Peer</th>
                <th className="px-4 py-2">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {device.interfaces.map((iface) => (
                <tr key={iface.id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-2 font-mono font-medium text-cyan-300">{iface.name}</td>
                  <td className="px-4 py-2 font-mono text-slate-300">
                    {iface.type_label || iface.type_value || "—"}{" "}
                    <span className="text-slate-500">({formatSpeed(iface.speed)})</span>
                  </td>
                  <td className="px-4 py-2 font-mono text-slate-200">
                    {iface.untagged_vlan
                      ? `U:${iface.untagged_vlan.vid}`
                      : iface.tagged_vlans.length > 0
                        ? `T:${iface.tagged_vlans.map((v) => v.vid).join(",")}`
                        : "—"}
                  </td>
                  <td className="px-4 py-2 font-mono text-slate-300">
                    <div>{iface.mac_address || "—"}</div>
                    {iface.ip_addresses.length > 0 && (
                      <div className="text-[11px] text-cyan-300">
                        {iface.ip_addresses.join(", ")}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2 font-mono">
                    {iface.connected_device_name ? (
                      iface.connected_device_id ? (
                        <Link
                          to={`/devices/${iface.connected_device_id}`}
                          className="text-emerald-300 hover:underline"
                        >
                          {iface.connected_device_name} [{iface.connected_interface_name}]
                        </Link>
                      ) : (
                        <span className="text-slate-200">
                          {iface.connected_device_name} [{iface.connected_interface_name}]
                        </span>
                      )
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-slate-400">{iface.description || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pacer-Only Persistent Notes & Tags */}
      <form onSubmit={handleSaveMeta} className="noc-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <StickyNote className="h-4 w-4 text-cyan-400" />
            Pacer Operational Notes & Tags (Preserved Across NetBox Syncs)
          </div>
          {savedNotice && <span className="text-xs text-emerald-400">Saved to PostgreSQL</span>}
        </div>

        <div className="grid gap-3 lg:grid-cols-3">
          <textarea
            rows={3}
            value={pacerNotes}
            onChange={(e) => setPacerNotes(e.target.value)}
            placeholder="Local NOC notes, maintenance reminders, physical cabinet quirks..."
            className="noc-input lg:col-span-2 text-xs"
          />
          <div className="flex flex-col justify-between gap-2">
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-slate-400">
                Custom Tags (comma-separated)
              </label>
              <input
                type="text"
                value={pacerTagsInput}
                onChange={(e) => setPacerTagsInput(e.target.value)}
                placeholder="e.g. legacy-ios, poe-critical, warehouse"
                className="noc-input mt-1 w-full font-mono text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={savingMeta}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingMeta ? "Saving..." : "Save Pacer Metadata"}
            </button>
          </div>
        </div>
      </form>

      {device.primary_ip4 && (
        <NetworkToolsModal
          isOpen={toolModal.open}
          mode={toolModal.mode}
          target={device.primary_ip4}
          deviceName={device.name}
          onClose={() => setToolModal((prev) => ({ ...prev, open: false }))}
        />
      )}

      <CliVerifyModal
        isOpen={cliModalOpen}
        device={device}
        onClose={() => setCliModalOpen(false)}
      />
    </div>
  );
}
