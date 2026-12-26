import { useEffect, useState } from "react";
import { api, authFetch } from "../api/client";
import { Activity, KeyRound, RefreshCw, Route, Server, Terminal, X } from "lucide-react";
import type { DiagnosticSource } from "../types";

export type ToolMode = "ping" | "traceroute";

interface NetworkToolsModalProps {
  isOpen: boolean;
  mode: ToolMode;
  target: string;
  deviceName: string;
  onClose: () => void;
}

interface PingResult {
  target: string;
  source: string;
  vendor?: string;
  command?: string;
  reachable: boolean;
  packet_loss_pct: number | null;
  rtt_ms: { min: number; avg: number; max: number } | null;
  raw_output: string;
}

interface TraceResult {
  target: string;
  source: string;
  vendor?: string;
  command?: string;
  success: boolean;
  raw_output: string;
}

const SESSION_SSH_USER_KEY = "pacer_ssh_user";
const SESSION_SSH_PASS_KEY = "pacer_ssh_pass";

export function NetworkToolsModal({
  isOpen,
  mode,
  target,
  deviceName,
  onClose,
}: NetworkToolsModalProps) {
  const [sources, setSources] = useState<DiagnosticSource[]>([]);
  const [sshDefaultsReady, setSshDefaultsReady] = useState(false);
  const [sourceDeviceId, setSourceDeviceId] = useState<string>(""); // "" = local pacer-server
  const [sourceInterface, setSourceInterface] = useState("");
  const [sshUser, setSshUser] = useState(() => window.sessionStorage.getItem(SESSION_SSH_USER_KEY) || "");
  const [sshPass, setSshPass] = useState(() => window.sessionStorage.getItem(SESSION_SSH_PASS_KEY) || "");
  const [showCreds, setShowCreds] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pingRes, setPingRes] = useState<PingResult | null>(null);
  const [traceRes, setTraceRes] = useState<TraceResult | null>(null);

  const cleanIp = target.split("/")[0];
  const isRemote = sourceDeviceId !== "";
  const activeSource = sources.find((s) => String(s.id) === sourceDeviceId);

  useEffect(() => {
    if (!isOpen) return;
    api
      .getDiagnosticSources()
      .then((res) => {
        setSources(res.sources || []);
        setSshDefaultsReady(res.ssh_defaults_configured);
        if (!sshUser && res.default_ssh_username) {
          setSshUser(res.default_ssh_username);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const runTool = async (overrideSourceId?: string) => {
    const srcId = overrideSourceId !== undefined ? overrideSourceId : sourceDeviceId;
    setLoading(true);
    setError(null);
    setPingRes(null);
    setTraceRes(null);
    try {
      if (srcId && sshUser.trim()) {
        window.sessionStorage.setItem(SESSION_SSH_USER_KEY, sshUser.trim());
      }
      if (srcId && sshPass) {
        window.sessionStorage.setItem(SESSION_SSH_PASS_KEY, sshPass);
      }

      const endpoint = mode === "ping" ? "/api/tools/ping" : "/api/tools/traceroute";
      const baseBody: Record<string, unknown> =
        mode === "ping" ? { target: cleanIp, count: 4 } : { target: cleanIp, max_hops: 15 };

      if (srcId) {
        baseBody.source_device_id = Number(srcId);
        if (sourceInterface.trim()) baseBody.source_interface = sourceInterface.trim();
        if (sshUser.trim()) baseBody.ssh_username = sshUser.trim();
        if (sshPass) baseBody.ssh_password = sshPass;
      }

      const resp = await authFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(baseBody),
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.detail || `Request failed (${resp.status})`);
      }
      const data = await resp.json();
      if (mode === "ping") setPingRes(data);
      else setTraceRes(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tool execution failed");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && target) {
      setSourceDeviceId("");
      runTool("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, mode, target]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden rounded-lg border border-slate-700 bg-noc-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-noc-elevated/80 px-4 py-3">
          <div className="flex items-center gap-2.5">
            {mode === "ping" ? (
              <Activity className="h-4 w-4 text-emerald-400" />
            ) : (
              <Route className="h-4 w-4 text-cyan-400" />
            )}
            <span className="font-mono text-sm font-semibold text-slate-100">
              {mode === "ping" ? "ICMP Ping" : "Traceroute"} · {deviceName}
            </span>
            <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-xs text-cyan-300">
              {cleanIp}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-4">
          {/* Source Selector: pacer-server OR Cisco Switch / MikroTik Router via SSH */}
          <div className="rounded-md border border-slate-800 bg-noc-bg/80 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1.5 text-slate-400">
                <Server className="h-3.5 w-3.5 text-cyan-400" />
                <span>Run From:</span>
              </div>
              <select
                value={sourceDeviceId}
                onChange={(e) => {
                  const next = e.target.value;
                  setSourceDeviceId(next);
                  if (next && !sshDefaultsReady && !sshPass) {
                    setShowCreds(true);
                  }
                }}
                className="noc-input flex-1 min-w-[200px] py-1 font-mono text-xs"
              >
                <option value="">pacer-server (Local NOC Server)</option>
                {sources.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.name} ({s.ip} · {s.vendor.toUpperCase()})
                  </option>
                ))}
              </select>

              {isRemote && (
                <button
                  type="button"
                  onClick={() => setShowCreds((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-500/40"
                >
                  <KeyRound className="h-3 w-3 text-amber-400" />
                  SSH Creds
                </button>
              )}

              <button
                type="button"
                onClick={() => runTool()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded border border-cyan-500/40 bg-cyan-500/15 px-3 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                {loading ? "Running..." : isRemote ? "Run via SSH" : "Run Again"}
              </button>
            </div>

            {isRemote && (
              <div className="grid gap-2 sm:grid-cols-3 text-xs">
                <input
                  type="text"
                  value={sourceInterface}
                  onChange={(e) => setSourceInterface(e.target.value)}
                  placeholder={
                    activeSource?.vendor === "mikrotik"
                      ? "Source iface (e.g. VLAN30-CCTV)"
                      : "Source iface (e.g. Vlan99)"
                  }
                  className="noc-input py-1 font-mono text-xs"
                />
                {(showCreds || !sshDefaultsReady) && (
                  <>
                    <input
                      type="text"
                      value={sshUser}
                      onChange={(e) => setSshUser(e.target.value)}
                      placeholder="SSH username (e.g. netadmin)"
                      className="noc-input py-1 font-mono text-xs"
                    />
                    <input
                      type="password"
                      value={sshPass}
                      onChange={(e) => setSshPass(e.target.value)}
                      placeholder="SSH password (tab session only)"
                      className="noc-input py-1 font-mono text-xs"
                    />
                  </>
                )}
              </div>
            )}
          </div>

          {pingRes && (
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="rounded border border-slate-800 bg-noc-bg p-2.5">
                <div className="text-[10px] uppercase text-slate-500">Status</div>
                <div
                  className={`mt-0.5 font-mono font-semibold ${
                    pingRes.reachable ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {pingRes.reachable ? "REACHABLE" : "UNREACHABLE"}
                </div>
              </div>
              <div className="rounded border border-slate-800 bg-noc-bg p-2.5">
                <div className="text-[10px] uppercase text-slate-500">Packet Loss</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-200">
                  {pingRes.packet_loss_pct !== null ? `${pingRes.packet_loss_pct}%` : "—"}
                </div>
              </div>
              <div className="rounded border border-slate-800 bg-noc-bg p-2.5">
                <div className="text-[10px] uppercase text-slate-500">Avg RTT</div>
                <div className="mt-0.5 font-mono font-semibold text-cyan-300">
                  {pingRes.rtt_ms ? `${pingRes.rtt_ms.avg} ms` : "—"}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="rounded-md border border-slate-800 bg-[#070b13] p-3">
            <div className="mb-2 flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-slate-500">
              <span className="flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5" />
                Live Output · {pingRes?.source || traceRes?.source || (activeSource ? activeSource.name : "pacer-server")}
              </span>
              {(pingRes?.command || traceRes?.command) && (
                <code className="normal-case text-cyan-400">
                  $ {pingRes?.command || traceRes?.command}
                </code>
              )}
            </div>
            <pre className="max-h-72 overflow-auto font-mono text-xs leading-relaxed text-slate-200">
              {loading
                ? isRemote
                  ? `Connecting via SSH to ${activeSource?.name || "remote host"} and executing ${mode} to ${cleanIp}...`
                  : mode === "ping"
                    ? `Pinging ${cleanIp} with 4 ICMP packets...`
                    : `Tracing route to ${cleanIp} (up to 15 hops)...`
                : pingRes?.raw_output || traceRes?.raw_output || "No output."}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
