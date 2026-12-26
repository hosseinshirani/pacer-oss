import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Plug, RefreshCw } from "lucide-react";
import { api, formatRelativeTime } from "../api/client";
import type { NetBoxTestResult, SyncLog, SyncStatus } from "../types";
import { StatusPill } from "../components/StatusPill";

export function SyncPage() {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [logs, setLogs] = useState<SyncLog[]>([]);
  const [testResult, setTestResult] = useState<NetBoxTestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    Promise.all([api.getSyncStatus(), api.getSyncLogs()])
      .then(([st, lg]) => {
        setStatus(st);
        setLogs(lg);
      })
      .catch((err: Error) => setError(err.message));
  };

  useEffect(() => {
    load();
  }, []);

  const handleTest = async () => {
    setTesting(true);
    setError(null);
    try {
      const res = await api.testNetBox();
      setTestResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection test failed");
    } finally {
      setTesting(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      await api.runSync();
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
      load();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            NetBox v4.7.5 Sync Console
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Read-only REST API ingestion into local PostgreSQL cache. Existing cached inventory is
            preserved if NetBox is unreachable.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={testing}
            onClick={handleTest}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-noc-surface px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 disabled:opacity-50"
          >
            <Plug className="h-3.5 w-3.5 text-cyan-400" />
            {testing ? "Testing..." : "Test Connection"}
          </button>

          <button
            type="button"
            disabled={syncing || status?.is_syncing}
            onClick={handleSync}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing NetBox..." : "Sync Now"}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Test Result Banner */}
      {testResult && (
        <div
          className={`noc-card flex flex-wrap items-center justify-between gap-3 p-4 text-xs ${
            testResult.reachable
              ? "border-emerald-500/40 bg-emerald-500/5"
              : "border-rose-500/40 bg-rose-500/5"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {testResult.reachable ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-rose-400" />
            )}
            <div>
              {testResult.reachable ? (
                <span className="text-emerald-200">
                  Connected to NetBox{" "}
                  <strong className="font-mono">v{testResult.netbox_version || "4.x"}</strong> at{" "}
                  <code className="font-mono">{testResult.netbox_url}</code> (
                  {testResult.latency_ms}ms)
                </span>
              ) : (
                <span className="text-rose-200">{testResult.error || "NetBox unreachable"}</span>
              )}
            </div>
          </div>
          <StatusPill status={testResult.reachable ? "connected" : "failed"} />
        </div>
      )}

      {/* Cached Entity Counts */}
      <div className="noc-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Local PostgreSQL Cache
          </h2>
          <span className="font-mono text-xs text-slate-400">
            Last successful sync: {formatRelativeTime(status?.last_success_at)}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
          {Object.entries(status?.cached_counts ?? {}).map(([key, count]) => (
            <div
              key={key}
              className="rounded border border-slate-800 bg-noc-bg/80 px-3 py-2"
            >
              <div className="font-mono text-[10px] uppercase text-slate-500">
                {key.replace("_", " ")}
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-100">
                {count.toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Sync History Logs */}
      <div className="noc-card overflow-hidden">
        <div className="border-b border-slate-800/90 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-300">
          Sync Execution History
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-noc-elevated/60 font-mono text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Run #</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Started</th>
                <th className="px-4 py-2.5">Duration</th>
                <th className="px-4 py-2.5">Objects Synced / Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No sync runs recorded yet. Click <strong>Sync Now</strong> to pull from NetBox.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-slate-300">#{log.id}</td>
                    <td className="px-4 py-2.5">
                      <StatusPill status={log.status} />
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-300">
                      {new Date(log.started_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-300">
                      {log.duration_ms != null ? `${(log.duration_ms / 1000).toFixed(2)}s` : "—"}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {log.error_message ? (
                        <span className="text-rose-300">{log.error_message}</span>
                      ) : (
                        <span className="text-slate-300">
                          {Object.entries(log.counts || {})
                            .map(([k, v]) => `${k}:${v}`)
                            .join(" · ") || "—"}
                        </span>
                      )}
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
