import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Cable, Cpu, GitBranch, Network, ShieldAlert } from "lucide-react";
import type { InterfaceItem } from "../types";
import { formatSpeed } from "../api/client";
import { StatusPill } from "./StatusPill";

interface SwitchPortStripProps {
  interfaces: InterfaceItem[];
  deviceId: number;
}

function isVirtualInterface(iface: InterfaceItem): boolean {
  const t = iface.type_value.toLowerCase();
  const n = iface.name.toLowerCase();
  return (
    t === "virtual" ||
    t === "lag" ||
    t === "bridge" ||
    n.startsWith("vlan") ||
    n.startsWith("loopback") ||
    n.startsWith("lo") ||
    n.startsWith("po") ||
    n.startsWith("bridge")
  );
}

function isSfpOrUplinkPort(iface: InterfaceItem): boolean {
  const combined = `${iface.name} ${iface.type_value} ${iface.type_label}`.toLowerCase();
  return (
    combined.includes("sfp") ||
    combined.includes("qsfp") ||
    combined.includes("xfp") ||
    combined.includes("10gbase") ||
    combined.includes("25gbase") ||
    combined.includes("40gbase") ||
    combined.includes("tengig") ||
    combined.startsWith("te") ||
    combined.startsWith("fo")
  );
}

function shortPortLabel(name: string): string {
  // Compact labels for faceplate tiles: Gi1/0/24 -> 24, ether3 -> e3, sfp-sfpplus1 -> SFP1
  const slashMatch = name.match(/\/(\d+)$/);
  if (slashMatch) return slashMatch[1];
  const etherMatch = name.match(/^ether(\d+)$/i);
  if (etherMatch) return `e${etherMatch[1]}`;
  const sfpMatch = name.match(/sfp[^\d]*(\d+)$/i);
  if (sfpMatch) return `S${sfpMatch[1]}`;
  return name.length > 6 ? name.slice(-5) : name;
}

function portTileClasses(iface: InterfaceItem, selected: boolean): string {
  const ring = selected ? "ring-2 ring-cyan-400 ring-offset-1 ring-offset-noc-bg" : "";
  if (!iface.enabled) {
    return `${ring} border-amber-500/40 bg-amber-950/30 text-amber-300/80 hover:border-amber-400`;
  }
  if (iface.cable_id && iface.is_uplink) {
    return `${ring} border-cyan-500/60 bg-cyan-500/20 text-cyan-200 hover:border-cyan-400`;
  }
  if (iface.cable_id) {
    return `${ring} border-emerald-500/60 bg-emerald-500/20 text-emerald-200 hover:border-emerald-400`;
  }
  return `${ring} border-slate-700/80 bg-slate-900/90 text-slate-400 hover:border-slate-500 hover:text-slate-200`;
}

export function SwitchPortStrip({ interfaces, deviceId }: SwitchPortStripProps) {
  const [selectedId, setSelectedId] = useState<number | null>(
    () => interfaces.find((i) => i.cable_id)?.id ?? interfaces[0]?.id ?? null
  );
  const [showVirtual, setShowVirtual] = useState(false);

  const { copperPorts, sfpPorts, virtualPorts } = useMemo(() => {
    const copper: InterfaceItem[] = [];
    const sfp: InterfaceItem[] = [];
    const virt: InterfaceItem[] = [];
    for (const iface of interfaces) {
      if (isVirtualInterface(iface)) {
        virt.push(iface);
      } else if (isSfpOrUplinkPort(iface)) {
        sfp.push(iface);
      } else {
        copper.push(iface);
      }
    }
    return { copperPorts: copper, sfpPorts: sfp, virtualPorts: virt };
  }, [interfaces]);

  // Split copper ports into Cisco/enterprise-style odd (top) and even (bottom) rows when >= 12 ports
  const useTwoRowFaceplate = copperPorts.length >= 12;
  const topRow = useTwoRowFaceplate ? copperPorts.filter((_, idx) => idx % 2 === 0) : copperPorts;
  const bottomRow = useTwoRowFaceplate ? copperPorts.filter((_, idx) => idx % 2 === 1) : [];

  const selected = interfaces.find((i) => i.id === selectedId) ?? null;

  if (interfaces.length === 0) {
    return (
      <div className="noc-card p-6 text-center text-sm text-slate-400">
        No interfaces synced from NetBox for this device.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Faceplate Chassis Card */}
      <div className="noc-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 bg-noc-elevated/60 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Cpu className="h-4 w-4 text-cyan-400" />
            Switch Port Visual ({copperPorts.length + sfpPorts.length} physical
            {virtualPorts.length > 0 ? ` · ${virtualPorts.length} virtual` : ""})
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-emerald-500/70 bg-emerald-500/25" />
              Connected
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-cyan-500/70 bg-cyan-500/25" />
              Uplink / Trunk
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-amber-500/50 bg-amber-950/50" />
              Disabled
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-slate-700 bg-slate-900" />
              Unpatched
            </span>
            {virtualPorts.length > 0 && (
              <button
                type="button"
                onClick={() => setShowVirtual((v) => !v)}
                className="ml-2 rounded border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-300 hover:border-slate-600"
              >
                {showVirtual ? "Hide" : "Show"} Virtual ({virtualPorts.length})
              </button>
            )}
          </div>
        </div>

        {/* Physical Faceplate Bezel */}
        <div className="overflow-x-auto bg-[#070b13] p-4">
          <div className="inline-flex min-w-full items-stretch gap-5 rounded-md border border-slate-800 bg-slate-950/90 p-3.5 shadow-inner">
            {/* Copper / Access Bay */}
            {copperPorts.length > 0 && (
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                  Access / Copper Ports
                </div>
                <div className="space-y-1.5">
                  <div className="flex gap-1.5">
                    {topRow.map((iface) => (
                      <button
                        key={iface.id}
                        type="button"
                        onClick={() => setSelectedId(iface.id)}
                        title={`${iface.name}${iface.connected_device_name ? ` → ${iface.connected_device_name}` : ""}`}
                        className={`flex h-11 w-10 shrink-0 flex-col items-center justify-center rounded border font-mono text-[11px] font-semibold transition ${portTileClasses(
                          iface,
                          selectedId === iface.id
                        )}`}
                      >
                        <span>{shortPortLabel(iface.name)}</span>
                        <span className="text-[9px] font-normal opacity-75">
                          {iface.untagged_vlan ? `V${iface.untagged_vlan.vid}` : iface.mode === "tagged" ? "TRK" : "—"}
                        </span>
                      </button>
                    ))}
                  </div>
                  {bottomRow.length > 0 && (
                    <div className="flex gap-1.5">
                      {bottomRow.map((iface) => (
                        <button
                          key={iface.id}
                          type="button"
                          onClick={() => setSelectedId(iface.id)}
                          title={`${iface.name}${iface.connected_device_name ? ` → ${iface.connected_device_name}` : ""}`}
                          className={`flex h-11 w-10 shrink-0 flex-col items-center justify-center rounded border font-mono text-[11px] font-semibold transition ${portTileClasses(
                            iface,
                            selectedId === iface.id
                          )}`}
                        >
                          <span>{shortPortLabel(iface.name)}</span>
                          <span className="text-[9px] font-normal opacity-75">
                            {iface.untagged_vlan ? `V${iface.untagged_vlan.vid}` : iface.mode === "tagged" ? "TRK" : "—"}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SFP / Fiber / Uplink Bay */}
            {sfpPorts.length > 0 && (
              <div className="border-l border-slate-800 pl-4 space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-widest text-cyan-500/80">
                  SFP / Uplinks
                </div>
                <div className="grid grid-flow-col grid-rows-2 gap-1.5">
                  {sfpPorts.map((iface) => (
                    <button
                      key={iface.id}
                      type="button"
                      onClick={() => setSelectedId(iface.id)}
                      title={`${iface.name}${iface.connected_device_name ? ` → ${iface.connected_device_name}` : ""}`}
                      className={`flex h-11 w-12 shrink-0 flex-col items-center justify-center rounded border font-mono text-[11px] font-semibold transition ${portTileClasses(
                        iface,
                        selectedId === iface.id
                      )}`}
                    >
                      <span>{shortPortLabel(iface.name)}</span>
                      <span className="text-[9px] font-normal opacity-75">
                        {formatSpeed(iface.speed)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Virtual / SVI / LAG Strip */}
          {showVirtual && virtualPorts.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {virtualPorts.map((iface) => (
                <button
                  key={iface.id}
                  type="button"
                  onClick={() => setSelectedId(iface.id)}
                  className={`rounded border px-2.5 py-1 font-mono text-xs transition ${
                    selectedId === iface.id
                      ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                      : "border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                  }`}
                >
                  {iface.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Selected Port Inspector Panel */}
      {selected && (
        <div className="noc-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-3">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-base font-semibold text-cyan-300">
                  {selected.name}
                </span>
                <StatusPill status={selected.enabled ? "active" : "offline"} />
                {selected.is_uplink && (
                  <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] uppercase text-cyan-300">
                    Uplink / Trunk
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {selected.description || "No interface description in NetBox"}
              </p>
            </div>

            {selected.connected_device_id && (
              <div className="flex items-center gap-2">
                <Link
                  to={`/devices/${selected.connected_device_id}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  <Network className="h-3.5 w-3.5" />
                  Inspect {selected.connected_device_name}
                </Link>
                <Link
                  to={`/path-trace?source=${selected.connected_device_id}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  Trace Neighbor
                </Link>
              </div>
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-4 text-xs sm:grid-cols-3 lg:grid-cols-5">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Type / Speed</div>
              <div className="mt-1 font-mono text-slate-200">
                {selected.type_label || selected.type_value || "—"}
              </div>
              <div className="font-mono text-[11px] text-slate-400">
                Speed: {formatSpeed(selected.speed)} {selected.duplex ? `· ${selected.duplex}` : ""}
              </div>
            </div>

            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-500">MAC / IPs</div>
              <div className="mt-1 font-mono text-slate-200">
                {selected.mac_address || "—"}
              </div>
              {selected.ip_addresses.length > 0 && (
                <div className="mt-0.5 font-mono text-[11px] text-cyan-300">
                  {selected.ip_addresses.join(", ")}
                </div>
              )}
            </div>

            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-500">VLAN Config</div>
              <div className="mt-1 font-mono text-slate-200">
                {selected.untagged_vlan
                  ? `Untagged: ${selected.untagged_vlan.vid} (${selected.untagged_vlan.name})`
                  : selected.mode
                    ? `Mode: ${selected.mode}`
                    : "Unassigned"}
              </div>
              {selected.tagged_vlans.length > 0 && (
                <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                  Tagged: {selected.tagged_vlans.map((v) => v.vid).join(", ")}
                </div>
              )}
            </div>

            <div className="col-span-2">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">
                Connected Peer & Cable
              </div>
              {selected.cable_id ? (
                <div className="mt-1 flex items-center gap-2">
                  <Cable className="h-4 w-4 shrink-0 text-emerald-400" />
                  <div className="font-mono text-slate-200">
                    {selected.connected_device_name || "External Termination"}{" "}
                    <span className="text-slate-400">
                      [{selected.connected_interface_name || "port"}]
                    </span>
                    <div className="text-[11px] text-slate-400">
                      Cable #{selected.cable_id}
                      {selected.cable_label ? ` · ${selected.cable_label}` : ""}
                      {selected.cable_type ? ` · ${selected.cable_type}` : ""}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-1 flex items-center gap-1.5 text-slate-500">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  No documented NetBox cable on this port (Device #{deviceId})
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
