import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, Cable, GitBranch, Printer, QrCode } from "lucide-react";
import { api } from "../api/client";
import type { CableLabelItem } from "../types";
import { StatusPill } from "../components/StatusPill";

export function DeviceQrResolvePage() {
  const { identifier } = useParams<{ identifier: string }>();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!identifier) return;
    api
      .resolveDeviceQr(identifier)
      .then((dev) => {
        navigate(`/devices/${dev.id}`, { replace: true });
      })
      .catch((err: Error) => {
        setError(err.message);
      });
  }, [identifier, navigate]);

  if (!error) {
    return (
      <div className="noc-card p-6 text-xs text-slate-300">
        Resolving QR device <code className="font-mono text-cyan-300">{identifier}</code>...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="noc-card border-rose-500/40 p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-rose-300">
          <AlertTriangle className="h-4 w-4" />
          QR Device Not Found
        </div>
        <p className="text-xs text-slate-300">{error}</p>
        <Link
          to={`/search?q=${encodeURIComponent(identifier || "")}`}
          className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200"
        >
          Search Inventory for "{identifier}"
        </Link>
      </div>
    </div>
  );
}

export function CableQrResolvePage() {
  const { identifier } = useParams<{ identifier: string }>();
  const [cable, setCable] = useState<CableLabelItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!identifier) return;
    setLoading(true);
    setError(null);
    api
      .resolveCableQr(identifier)
      .then(setCable)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [identifier]);

  if (loading) {
    return <div className="text-xs text-slate-400">Resolving cable QR...</div>;
  }

  if (error || !cable) {
    return (
      <div className="noc-card border-rose-500/40 p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-rose-300">
          <AlertTriangle className="h-4 w-4" />
          Cable QR Not Found
        </div>
        <p className="text-xs text-slate-300">{error || "Cable not found."}</p>
        <Link to="/labels?mode=cables" className="text-xs text-cyan-400 underline">
          Browse all cables in Label Studio →
        </Link>
      </div>
    );
  }

  const traceTargetId = cable.side_b_device_id || cable.side_a_device_id;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="noc-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-cyan-400">
              <QrCode className="h-4 w-4" />
              Physical Cable Inspector · NetBox #{cable.id}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-2xl font-bold text-slate-100">
                {cable.effective_label}
              </h1>
              <StatusPill status={cable.status} size="md" />
              <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-200">
                {cable.cable_class} · {cable.class_title}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Standard Jacket: <strong className="text-slate-200">{cable.jacket_color}</strong>
              {!cable.is_labeled && (
                <span className="ml-2 text-amber-300">
                  (Suggested ID — not yet written to NetBox)
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {traceTargetId && (
              <Link
                to={`/path-trace?source=${traceTargetId}`}
                className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
              >
                <GitBranch className="h-3.5 w-3.5" />
                Trace Path
              </Link>
            )}
            <Link
              to={`/labels?mode=cables&q=${encodeURIComponent(cable.effective_label)}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
            >
              <Printer className="h-3.5 w-3.5" />
              Print 100×60mm Label
            </Link>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-noc-bg/80 p-4 space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
              Side A · Upstream
            </div>
            {cable.side_a_device_id ? (
              <Link
                to={`/devices/${cable.side_a_device_id}`}
                className="block font-mono text-base font-semibold text-cyan-300 hover:underline"
              >
                {cable.side_a_device}
              </Link>
            ) : (
              <div className="font-mono text-base font-semibold text-slate-100">
                {cable.side_a_device}
              </div>
            )}
            <div className="flex items-center gap-1.5 font-mono text-xs text-slate-200">
              <Cable className="h-3.5 w-3.5 text-slate-400" />
              Port: <strong>{cable.side_a_port}</strong>
            </div>
            <div className="text-[11px] text-slate-400">
              {[cable.side_a_role, cable.side_a_location, cable.side_a_rack]
                .filter(Boolean)
                .join(" · ") || "—"}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-noc-bg/80 p-4 space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-amber-400">
              Side B · Downstream
            </div>
            {cable.side_b_device_id ? (
              <Link
                to={`/devices/${cable.side_b_device_id}`}
                className="block font-mono text-base font-semibold text-cyan-300 hover:underline"
              >
                {cable.side_b_device}
              </Link>
            ) : (
              <div className="font-mono text-base font-semibold text-slate-100">
                {cable.side_b_device}
              </div>
            )}
            <div className="flex items-center gap-1.5 font-mono text-xs text-slate-200">
              <Cable className="h-3.5 w-3.5 text-slate-400" />
              Port: <strong>{cable.side_b_port}</strong>
            </div>
            <div className="text-[11px] text-slate-400">
              {[cable.side_b_role, cable.side_b_location, cable.side_b_rack]
                .filter(Boolean)
                .join(" · ") || "—"}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
