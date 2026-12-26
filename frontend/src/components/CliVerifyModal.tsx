import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Terminal, X } from "lucide-react";
import type { DeviceDetail } from "../types";

type CliProfileId = "cisco" | "mikrotik" | "esxi" | "linux" | "windows" | "generic";

interface CliCommand {
  cmd: string;
  purpose: string;
}

interface CliProfile {
  id: CliProfileId;
  label: string;
  shellHint: string;
  commands: (ip: string) => CliCommand[];
}

const PROFILES: CliProfile[] = [
  {
    id: "cisco",
    label: "Cisco IOS",
    shellHint: "Privileged EXEC (#) — Catalyst 2960 / 3850 / IOS-XE",
    commands: () => [
      { cmd: "show version", purpose: "Model, IOS version, uptime, serial number" },
      { cmd: "show inventory", purpose: "Chassis, PSU, and SFP transceiver serials" },
      { cmd: "show ip interface brief", purpose: "L3 interfaces, IPs, and link/protocol state" },
      { cmd: "show interfaces status", purpose: "All switch ports, VLANs, speed/duplex, media" },
      { cmd: "show vlan brief", purpose: "Configured VLANs and assigned access ports" },
      { cmd: "show cdp neighbors detail", purpose: "Upstream/downstream Cisco devices & remote ports" },
      { cmd: "show lldp neighbors detail", purpose: "Non-Cisco neighbors (MikroTik, APs, IPPs, servers)" },
      { cmd: "show mac address-table", purpose: "Learned MAC addresses mapped to ports & VLANs" },
      { cmd: "show power inline", purpose: "PoE status and wattage per port (APs, CCTV, IPPs)" },
    ],
  },
  {
    id: "mikrotik",
    label: "MikroTik",
    shellHint: "RouterOS CLI — CCR / CRS / cAP ax / hAP",
    commands: () => [
      { cmd: "/system identity print", purpose: "Device hostname / identity" },
      { cmd: "/system routerboard print", purpose: "Hardware model, serial number, firmware" },
      { cmd: "/system resource print", purpose: "RouterOS version, uptime, CPU & memory" },
      { cmd: "/interface print", purpose: "All interfaces, MACs, and running state" },
      { cmd: "/interface bridge port print", purpose: "Bridge/switch port membership & PVIDs" },
      { cmd: "/ip address print", purpose: "Assigned IPv4 addresses and interfaces" },
      { cmd: "/ip neighbor print detail", purpose: "Discovered MNDP / CDP / LLDP neighbors" },
      { cmd: "/ip arp print", purpose: "Active ARP table (IP-to-MAC mapping)" },
    ],
  },
  {
    id: "esxi",
    label: "HPE / ESXi",
    shellHint: "ESXi SSH Shell — HPE ProLiant / VMware hosts",
    commands: () => [
      { cmd: "esxcli system version get", purpose: "ESXi version and build number" },
      { cmd: "esxcli hardware platform get", purpose: "Server vendor, model, and chassis serial" },
      { cmd: "esxcli network nic list", purpose: "Physical vmnic ports, MACs, link & speed" },
      { cmd: "esxcli network ip interface ipv4 get", purpose: "Management VMkernel IPs & netmasks" },
      { cmd: "esxcli network vswitch standard list", purpose: "vSwitches, portgroups, and physical uplinks" },
      { cmd: "esxcli hardware pci list | grep -E \"Class|Device Name|Vendor Name\"", purpose: "Installed NIC, RAID, and PCIe subdevices" },
    ],
  },
  {
    id: "linux",
    label: "Linux",
    shellHint: "Bash — Ubuntu / Debian / RHEL servers",
    commands: () => [
      { cmd: "hostnamectl", purpose: "Hostname, OS release, kernel, hardware model" },
      { cmd: "ip -br addr", purpose: "Interfaces, link state, and assigned IPs" },
      { cmd: "ip -br link", purpose: "Physical/virtual NIC MAC addresses" },
      { cmd: "ip route", purpose: "Default gateway and routing table" },
      { cmd: "sudo dmidecode -t system", purpose: "Chassis manufacturer, model, and serial" },
      { cmd: "sudo dmidecode -t baseboard", purpose: "Motherboard model & serial (subdevice info)" },
      { cmd: "lspci | grep -iE \"net|eth|raid|vga\"", purpose: "Installed NICs, RAID controllers, PCIe cards" },
      { cmd: "lldpctl", purpose: "Upstream switch name & port (requires lldpd)" },
    ],
  },
  {
    id: "windows",
    label: "Windows",
    shellHint: "PowerShell / CMD — Workstations & Windows Servers",
    commands: () => [
      { cmd: "hostname", purpose: "Computer name" },
      { cmd: "ipconfig /all", purpose: "All NICs, MAC addresses, IPs, gateways, DNS" },
      { cmd: "Get-NetAdapter | Format-Table Name, InterfaceDescription, Status, MacAddress, LinkSpeed", purpose: "NIC status, MACs, and link speeds (PowerShell)" },
      { cmd: "Get-CimInstance Win32_BIOS | Select-Object Manufacturer, SerialNumber", purpose: "BIOS and chassis serial number (PowerShell)" },
      { cmd: "Get-CimInstance Win32_BaseBoard | Select-Object Manufacturer, Product, SerialNumber", purpose: "Motherboard model & serial (PowerShell)" },
      { cmd: "Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer, Model, UserName", purpose: "Hardware model & logged-in user (PowerShell)" },
    ],
  },
  {
    id: "generic",
    label: "CCTV / IPP / Generic",
    shellHint: "Run from workstation or jump host — Cameras, IP Phones, NVRs, Printers",
    commands: (ip: string) => [
      { cmd: `ping -c 4 ${ip}`, purpose: "Basic ICMP reachability check" },
      { cmd: `arp -a | grep ${ip}`, purpose: "Verify MAC address on local subnet" },
      { cmd: `nmap -sV -Pn -p 22,23,80,443,161,554,5060,8000 ${ip}`, purpose: "Probe management, HTTP/HTTPS, SIP (IPP), and RTSP (CCTV)" },
      { cmd: `curl -kI https://${ip}`, purpose: "Inspect web management headers" },
      { cmd: `snmpwalk -v2c -c public ${ip} 1.3.6.1.2.1.1`, purpose: "Pull SNMP sysDescr, sysName, and uptime" },
    ],
  },
];

function detectProfile(device: DeviceDetail): CliProfileId {
  const haystack = [
    device.manufacturer_name,
    device.platform_name,
    device.device_type_model,
    device.role_name,
    device.name,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (/(cisco|catalyst|ws-c|c2960|c3850|ios-xe|\bios\b|nexus|\bmsw-|\bsw-)/.test(haystack)) {
    return "cisco";
  }
  if (/(mikrotik|routeros|routerboard|cap ax|hap ax|\bcrs\d|\bccr\d)/.test(haystack)) {
    return "mikrotik";
  }
  if (/(esxi|vmware|proliant|dl380|dl360|\bhpe\b|\bilo\b)/.test(haystack)) {
    return "esxi";
  }
  if (/(windows|microsoft|workstation|desktop|laptop|-pc\d)/.test(haystack)) {
    return "windows";
  }
  if (/(linux|ubuntu|debian|centos|rocky|alma|redhat|rhel)/.test(haystack)) {
    return "linux";
  }
  return "generic";
}

function stripCidr(ip: string): string {
  const clean = (ip || "").split("/")[0].trim();
  return clean || "<DEVICE_IP>";
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to textarea fallback
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

interface CliVerifyModalProps {
  isOpen: boolean;
  device: DeviceDetail;
  onClose: () => void;
}

export function CliVerifyModal({ isOpen, device, onClose }: CliVerifyModalProps) {
  const detectedProfile = useMemo(() => detectProfile(device), [device]);
  const [selectedProfile, setSelectedProfile] = useState<CliProfileId>(detectedProfile);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setSelectedProfile(detectedProfile);
  }, [detectedProfile, device.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeProfile = PROFILES.find((p) => p.id === selectedProfile) ?? PROFILES[0];
  const targetIp = stripCidr(device.primary_ip4);
  const commands = activeProfile.commands(targetIp);

  const handleCopy = async (text: string, key: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    }
  };

  const handleCopyAll = () => {
    const block = commands.map((c) => c.cmd).join("\n");
    handleCopy(block, "__ALL__");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-slate-700/90 bg-noc-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-violet-500/40 bg-violet-500/15 text-violet-300">
              <Terminal className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-slate-100">
                CLI Verify · <span className="font-mono text-violet-300">{device.name}</span>
              </h2>
              <p className="truncate font-mono text-[11px] text-slate-400">
                {activeProfile.shellHint}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* NetBox Expected Info Strip */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-800/80 bg-noc-bg/60 px-5 py-2 font-mono text-[11px] text-slate-400">
          <span>
            IP: <strong className="text-cyan-300">{device.primary_ip4 || "—"}</strong>
          </span>
          <span>
            Model:{" "}
            <strong className="text-slate-200">
              {[device.manufacturer_name, device.device_type_model].filter(Boolean).join(" ") || "—"}
            </strong>
          </span>
          <span>
            Serial: <strong className="text-slate-200">{device.serial || "—"}</strong>
          </span>
        </div>

        {/* Profile Selector Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {PROFILES.map((profile) => {
              const isSelected = profile.id === activeProfile.id;
              const isAuto = profile.id === detectedProfile;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => setSelectedProfile(profile.id)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    isSelected
                      ? "border-violet-500/50 bg-violet-500/20 text-violet-200"
                      : "border-slate-800 bg-noc-bg/70 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  <span>{profile.label}</span>
                  {isAuto && (
                    <span className="rounded bg-violet-500/30 px-1 py-0.2 text-[9px] uppercase tracking-wider text-violet-200">
                      Auto
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleCopyAll}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-noc-bg px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-violet-500/50 hover:text-violet-200"
          >
            {copiedKey === "__ALL__" ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied All</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy All</span>
              </>
            )}
          </button>
        </div>

        {/* Commands List */}
        <div className="flex-1 space-y-2 overflow-y-auto p-5">
          {commands.map((item, idx) => {
            const key = `${activeProfile.id}-${idx}`;
            const isCopied = copiedKey === key;
            return (
              <div
                key={key}
                className="group flex items-start justify-between gap-3 rounded-md border border-slate-800 bg-noc-bg/85 px-3.5 py-2.5 transition-colors hover:border-slate-700"
              >
                <div className="min-w-0 flex-1">
                  <code className="block break-all font-mono text-xs text-emerald-300">
                    {item.cmd}
                  </code>
                  <p className="mt-0.5 text-[11px] text-slate-400">{item.purpose}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(item.cmd, key)}
                  className="shrink-0 inline-flex items-center gap-1 rounded border border-slate-700/80 bg-noc-surface px-2 py-1 text-[11px] text-slate-300 hover:border-violet-500/50 hover:text-violet-200"
                >
                  {isCopied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      <span className="text-emerald-300">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
