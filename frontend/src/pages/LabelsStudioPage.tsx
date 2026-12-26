import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Cable,
  Check,
  Download,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Server,
} from "lucide-react";
import { api } from "../api/client";
import type { CableLabelItem, DeviceFilters, DeviceLabelItem } from "../types";

type StudioMode = "devices" | "cables";

function DeviceThermalCard({ item }: { item: DeviceLabelItem }) {
  const siteLoc = [item.site_code, item.location_name].filter(Boolean).join(" / ") || "—";
  const rackPos = [item.rack_name, item.rack_position].filter(Boolean).join(" · ") || "—";

  return (
    <div
      style={{
        width: "100mm",
        height: "60mm",
        padding: "2.5mm",
        boxSizing: "border-box",
        backgroundColor: "#ffffff",
        color: "#000000",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          border: "1.6px solid #000000",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        {/* Top Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "1.6px solid #000000",
            padding: "1.2mm 2.2mm",
            backgroundColor: "#000000",
            color: "#ffffff",
            fontSize: "8.5pt",
            fontWeight: 700,
            letterSpacing: "0.04em",
          }}
        >
          <span>PACER NOC INFRASTRUCTURE</span>
          <span>{(item.role_name || "DEVICE").toUpperCase()}</span>
        </div>

        {/* Main Content + QR */}
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "1.8mm 2.2mm",
            gap: "2mm",
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: "13.5pt",
                fontWeight: 800,
                lineHeight: 1.15,
                wordBreak: "break-all",
                marginBottom: "1.6mm",
              }}
            >
              {item.display_hostname}
            </div>
            <div style={{ fontSize: "7.8pt", lineHeight: 1.38, fontWeight: 600 }}>
              <div>LOC : {siteLoc}</div>
              <div>IP  : {item.primary_ip4 || "N/A"}</div>
              <div
                style={{
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                HW  : {item.hardware_model || "Unspecified"}
              </div>
              <div>RACK: {rackPos}</div>
              <div>S/N : {item.serial || item.asset_tag || `#${item.id}`}</div>
            </div>
          </div>

          <div
            style={{
              width: "28mm",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              flexShrink: 0,
            }}
          >
            <div
              className="tsc-qr-box"
              style={{ width: "26.5mm", height: "26.5mm" }}
              dangerouslySetInnerHTML={{ __html: item.qr_svg }}
            />
            <span style={{ fontSize: "6.2pt", fontWeight: 700, marginTop: "0.6mm" }}>
              SCAN IN PACER
            </span>
          </div>
        </div>

        {/* Footer URL */}
        <div
          style={{
            borderTop: "1px solid #000000",
            padding: "0.9mm 2.2mm",
            fontSize: "6.5pt",
            fontWeight: 600,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {item.qr_url}
        </div>
      </div>
    </div>
  );
}

function CableDualThermalCard({ item, foldGapMm = 12 }: { item: CableLabelItem; foldGapMm?: number }) {
  const safeGap = Math.max(0, Math.min(24, foldGapMm));
  const renderHalf = (endTag: "END A" | "END B") => (
    <div
      style={{
        width: "100%",
        height: "27mm",
        border: "1.5px solid #000000",
        boxSizing: "border-box",
        display: "flex",
        alignItems: "stretch",
        justifyContent: "space-between",
        padding: "0.8mm 1.4mm",
      }}
    >
      {/* Left Wing (Side 1 of Folded Flag: Cable ID + A/B Port Map) */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          paddingRight: "1mm",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "1px solid #000000",
            paddingBottom: "0.5mm",
            gap: "1mm",
          }}
        >
          <span style={{ fontSize: "10.5pt", fontWeight: 800, whiteSpace: "nowrap" }}>
            {item.effective_label}
          </span>
          <span
            style={{
              fontSize: "6pt",
              fontWeight: 700,
              backgroundColor: "#000000",
              color: "#ffffff",
              padding: "0.2mm 1mm",
              whiteSpace: "nowrap",
            }}
          >
            {item.cable_class} · {endTag}
          </span>
        </div>

        <div style={{ fontSize: "6.8pt", fontWeight: 700, lineHeight: 1.3 }}>
          <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            A: {item.side_a_device} [{item.side_a_port}]
          </div>
          <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            B: {item.side_b_device} [{item.side_b_port}]
          </div>
        </div>
        <div style={{ fontSize: "5.8pt", fontWeight: 600 }}>
          PACER NOC · {item.jacket_color} · #{item.id}
        </div>
      </div>

      {/* Center Blank Fold / Bend Zone (wraps cleanly over the cable — zero ink over bend!) */}
      {safeGap > 0 && (
        <div
          style={{
            width: `${safeGap}mm`,
            flexShrink: 0,
            borderLeft: "1px dotted #9ca3af",
            borderRight: "1px dotted #9ca3af",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
          }}
        >
          <span
            style={{
              writingMode: "vertical-rl",
              fontSize: "5pt",
              fontWeight: 700,
              color: "#9ca3af",
              letterSpacing: "0.06em",
            }}
          >
            FOLD
          </span>
        </div>
      )}

      {/* Right Wing (Side 2 of Folded Flag: Compact Cable ID + Scannable Vector QR) */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingLeft: "1.4mm",
          gap: "1.4mm",
        }}
      >
        <div
          style={{
            minWidth: 0,
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            height: "100%",
            padding: "0.5mm 0",
          }}
        >
          <div>
            <div style={{ fontSize: "9.5pt", fontWeight: 800, lineHeight: 1.1, wordBreak: "break-all" }}>
              {item.effective_label}
            </div>
            <div style={{ fontSize: "6.4pt", fontWeight: 700, marginTop: "0.8mm" }}>
              {item.cable_class} · {endTag}
            </div>
          </div>
          <div style={{ fontSize: "5.8pt", fontWeight: 700, lineHeight: 1.2 }}>
            SCAN QR
            <br />
            IN PACER
          </div>
        </div>

        <div
          className="tsc-qr-box"
          style={{ width: "20.5mm", height: "20.5mm", flexShrink: 0 }}
          dangerouslySetInnerHTML={{ __html: item.qr_svg }}
        />
      </div>
    </div>
  );

  return (
    <div
      style={{
        width: "100mm",
        height: "60mm",
        padding: "2mm",
        boxSizing: "border-box",
        backgroundColor: "#ffffff",
        color: "#000000",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      {renderHalf("END A")}
      <div
        style={{
          borderTop: "1px dashed #000000",
          textAlign: "center",
          fontSize: "5.5pt",
          lineHeight: "1.6mm",
          fontWeight: 700,
        }}
      >
        ✂ CUT HERE · FOLD AT CENTER ({safeGap}mm WRAP GAP) AROUND CABLE
      </div>
      {renderHalf("END B")}
    </div>
  );
}

export function LabelsStudioPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode: StudioMode = searchParams.get("mode") === "cables" ? "cables" : "devices";
  const preselectDevice = searchParams.get("device") || "";

  const [mode, setMode] = useState<StudioMode>(initialMode);
  const [publicUrl, setPublicUrl] = useState("");
  const [useStandardNames, setUseStandardNames] = useState(false);
  const [foldGapMm, setFoldGapMm] = useState(12);

  const [filters, setFilters] = useState<DeviceFilters>({ sites: [], roles: [], statuses: [] });
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [siteId, setSiteId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [siteCode, setSiteCode] = useState("");
  const [cableClass, setCableClass] = useState("");
  const [unlabeledOnly, setUnlabeledOnly] = useState(false);

  const [deviceItems, setDeviceItems] = useState<DeviceLabelItem[]>([]);
  const [cableItems, setCableItems] = useState<CableLabelItem[]>([]);
  const [selectedDeviceIds, setSelectedDeviceIds] = useState<Set<number>>(
    preselectDevice && /^\d+$/.test(preselectDevice)
      ? new Set([Number(preselectDevice)])
      : new Set()
  );
  const [selectedCableIds, setSelectedCableIds] = useState<Set<number>>(new Set());
  const [previewId, setPreviewId] = useState<number | null>(
    preselectDevice && /^\d+$/.test(preselectDevice) ? Number(preselectDevice) : null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getAuthConfig()
      .then((cfg) => setPublicUrl(cfg.public_url))
      .catch(() => setPublicUrl(window.location.origin));
    api
      .getDeviceFilters()
      .then(setFilters)
      .catch(() => {});
  }, []);

  const loadData = () => {
    setLoading(true);
    setError(null);
    if (mode === "devices") {
      api
        .getDeviceLabels({
          q: query || undefined,
          site_id: siteId || undefined,
          role_id: roleId || undefined,
          ids: preselectDevice || undefined,
          public_url: publicUrl || undefined,
          use_standard_names: useStandardNames,
        })
        .then((rows) => {
          setDeviceItems(rows);
          if (rows.length > 0 && (previewId === null || !rows.some((r) => r.id === previewId))) {
            setPreviewId(rows[0].id);
          }
        })
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoading(false));
    } else {
      api
        .getCableLabels({
          q: query || undefined,
          site_code: siteCode || undefined,
          cable_class: cableClass || undefined,
          unlabeled_only: unlabeledOnly || undefined,
          public_url: publicUrl || undefined,
          fold_gap_mm: foldGapMm,
        })
        .then((rows) => {
          setCableItems(rows);
          if (rows.length > 0 && (previewId === null || !rows.some((r) => r.id === previewId))) {
            setPreviewId(rows[0].id);
          }
        })
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoading(false));
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, query, siteId, roleId, siteCode, cableClass, unlabeledOnly, useStandardNames, publicUrl, preselectDevice, foldGapMm]);

  const switchMode = (next: StudioMode) => {
    setMode(next);
    setPreviewId(null);
    setSearchParams({ mode: next });
  };

  const selectedDevices = useMemo(
    () => deviceItems.filter((d) => selectedDeviceIds.has(d.id)),
    [deviceItems, selectedDeviceIds]
  );

  const selectedCables = useMemo(
    () => cableItems.filter((c) => selectedCableIds.has(c.id)),
    [cableItems, selectedCableIds]
  );

  const activeDevicePreview = useMemo(
    () => deviceItems.find((d) => d.id === previewId) || selectedDevices[0] || deviceItems[0] || null,
    [deviceItems, previewId, selectedDevices]
  );

  const activeCablePreview = useMemo(
    () => cableItems.find((c) => c.id === previewId) || selectedCables[0] || cableItems[0] || null,
    [cableItems, previewId, selectedCables]
  );

  const printDevicesList = selectedDevices.length > 0 ? selectedDevices : activeDevicePreview ? [activeDevicePreview] : [];
  const printCablesList = selectedCables.length > 0 ? selectedCables : activeCablePreview ? [activeCablePreview] : [];

  const toggleDevice = (id: number) => {
    setSelectedDeviceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleCable = (id: number) => {
    setSelectedCableIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    if (mode === "devices") {
      setSelectedDeviceIds(new Set(deviceItems.map((d) => d.id)));
    } else {
      setSelectedCableIds(new Set(cableItems.map((c) => c.id)));
    }
  };

  const clearSelection = () => {
    if (mode === "devices") setSelectedDeviceIds(new Set());
    else setSelectedCableIds(new Set());
  };

  const handlePrint = () => {
    window.print();
  };

  const handleQuickSinglePrint = (id: number) => {
    setPreviewId(id);
    if (mode === "devices") {
      setSelectedDeviceIds(new Set([id]));
    } else {
      setSelectedCableIds(new Set([id]));
    }
    window.setTimeout(() => window.print(), 120);
  };

  const handleDownloadTspl = () => {
    const blocks =
      mode === "devices"
        ? printDevicesList.map((d) => d.tspl)
        : printCablesList.map((c) => c.tspl || "");
    const content = blocks.filter(Boolean).join("\n\n");
    if (!content) return;
    const blob = new Blob([content + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pacer_${mode}_tsc_100x60mm.tspl`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printCount = mode === "devices" ? printDevicesList.length : printCablesList.length;

  return (
    <div>
      {/* Screen Studio Interface (hidden when printing) */}
      <div className="no-print space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-cyan-400" />
              <h1 className="text-xl font-semibold tracking-tight text-slate-100">
                Label & QR Studio · TSC TTP-244 PRO (100×60mm)
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Generate standardized asset tags &amp; dual-end cable stickers with Pacer
              QR codes calibrated for 100mm × 60mm thermal transfer stock.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTspl}
              disabled={printCount === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-noc-surface px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/40 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              Export Raw TSPL2 ({printCount})
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={printCount === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/20 px-4 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print on TSC 100×60mm ({printCount})
            </button>
          </div>
        </div>

        {/* Mode Tabs + QR Base URL Config */}
        <div className="noc-card flex flex-wrap items-center justify-between gap-3 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => switchMode("devices")}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                mode === "devices"
                  ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-200"
                  : "border-slate-800 bg-noc-bg text-slate-400 hover:text-slate-200"
              }`}
            >
              <Server className="h-3.5 w-3.5" />
              Device Asset Labels (100×60mm)
            </button>
            <button
              type="button"
              onClick={() => switchMode("cables")}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                mode === "cables"
                  ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-200"
                  : "border-slate-800 bg-noc-bg text-slate-400 hover:text-slate-200"
              }`}
            >
              <Cable className="h-3.5 w-3.5" />
              Dual-End Cable Stickers (2× 100×30mm per Label)
            </button>

            {preselectDevice && mode === "devices" && (
              <button
                type="button"
                onClick={() => setSearchParams({ mode: "devices" })}
                className="rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-500/20"
              >
                Showing Single Device #{preselectDevice} · Click to Show All
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {mode === "devices" ? (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                <input
                  type="checkbox"
                  checked={useStandardNames}
                  onChange={(e) => setUseStandardNames(e.target.checked)}
                  className="rounded border-slate-600 bg-noc-bg text-cyan-500"
                />
                <span>Use Suggested Standard Hostnames</span>
              </label>
            ) : (
              <div className="flex items-center gap-2 rounded-md border border-slate-800 bg-noc-bg px-2.5 py-1">
                <span className="font-mono text-[11px] text-cyan-300">
                  Center Fold Gap: {foldGapMm}mm ({Math.round(foldGapMm * 8)} dots)
                </span>
                <input
                  type="range"
                  min={0}
                  max={22}
                  step={1}
                  value={foldGapMm}
                  onChange={(e) => setFoldGapMm(Number(e.target.value))}
                  className="w-24 accent-cyan-400"
                />
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[11px] text-slate-400">QR URL:</span>
              <input
                type="text"
                value={publicUrl}
                onChange={(e) => setPublicUrl(e.target.value)}
                className="noc-input w-56 py-1 font-mono text-xs"
                placeholder="https://pacer.example.com"
              />
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                mode === "devices"
                  ? "Search hostname, IP, location, rack, serial..."
                  : "Search cable ID (HQ-TRK-001), switch, port..."
              }
              className="noc-input w-full !pl-9 py-1.5 text-xs"
            />
          </div>

          {mode === "devices" ? (
            <>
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
                <option value="">All Roles</option>
                {filters.roles.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    {r.name}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <input
                type="text"
                value={siteCode}
                onChange={(e) => setSiteCode(e.target.value.toUpperCase())}
                placeholder="Site code (e.g. HQ, DC)..."
                className="noc-input py-1.5 font-mono text-xs"
              />

              <select
                value={cableClass}
                onChange={(e) => setCableClass(e.target.value)}
                className="noc-input py-1.5 text-xs"
              >
                <option value="">All Cable Classes</option>
                <option value="TRK">TRK — Backbone / Uplinks</option>
                <option value="SRV">SRV — Servers / NAS / NVR</option>
                <option value="ACC">ACC — Access / PCs / IPPs</option>
                <option value="CAM">CAM — CCTV Drops</option>
              </select>
            </>
          )}

          <div className="flex items-center gap-2">
            {mode === "cables" && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={unlabeledOnly}
                  onChange={(e) => setUnlabeledOnly(e.target.checked)}
                />
                <span>Unlabeled</span>
              </label>
            )}
            <button
              type="button"
              onClick={selectAllVisible}
              className="rounded border border-slate-700 bg-noc-surface px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-500/40"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={clearSelection}
              className="rounded border border-slate-800 bg-noc-bg px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200"
            >
              Clear
            </button>
          </div>
        </div>

        {error && (
          <div className="noc-card border-rose-500/40 p-3 text-xs text-rose-200">{error}</div>
        )}

        {/* Split Workspace: Table Queue (Left) + Live 100x60mm Thermal Preview (Right) */}
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="noc-card overflow-hidden xl:col-span-7">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs">
              <span className="font-semibold uppercase tracking-wider text-slate-300">
                {mode === "devices"
                  ? `Devices (${deviceItems.length}) · Selected: ${selectedDeviceIds.size}`
                  : `Cables (${cableItems.length}) · Selected: ${selectedCableIds.size}`}
              </span>
              <button
                type="button"
                onClick={loadData}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-cyan-300"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>

            <div className="max-h-[540px] overflow-auto">
              {loading ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Generating QR vectors & standard labels...
                </div>
              ) : mode === "devices" ? (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-800 bg-noc-elevated font-mono text-[11px] uppercase text-slate-400">
                    <tr>
                      <th className="w-8 px-3 py-2" />
                      <th className="px-3 py-2">Label Hostname</th>
                      <th className="px-3 py-2">Role / Location</th>
                      <th className="px-3 py-2">IP</th>
                      <th className="px-3 py-2 text-right">Print</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {deviceItems.map((d) => {
                      const checked = selectedDeviceIds.has(d.id);
                      const isActive = activeDevicePreview?.id === d.id;
                      return (
                        <tr
                          key={d.id}
                          onClick={() => setPreviewId(d.id)}
                          className={`cursor-pointer transition ${
                            isActive ? "bg-cyan-500/10" : "hover:bg-slate-800/40"
                          }`}
                        >
                          <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDevice(d.id)}
                            />
                          </td>
                          <td className="px-3 py-2 font-mono">
                            <div className="font-semibold text-cyan-300">{d.display_hostname}</div>
                            {d.suggested_name !== d.name && (
                              <div className="text-[10px] text-slate-400">
                                Std: {d.suggested_name}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-300">
                            <div>{d.role_name}</div>
                            <div className="text-[11px] text-slate-500">
                              {[d.site_code, d.location_name, d.rack_name]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-300">
                            {d.primary_ip4 || "—"}
                          </td>
                          <td
                            className="px-3 py-2 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleQuickSinglePrint(d.id)}
                              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-[11px] text-slate-200 hover:border-emerald-500/50 hover:text-emerald-200"
                            >
                              <Printer className="h-3 w-3" />
                              1×
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-800 bg-noc-elevated font-mono text-[11px] uppercase text-slate-400">
                    <tr>
                      <th className="w-8 px-3 py-2" />
                      <th className="px-3 py-2">Cable ID</th>
                      <th className="px-3 py-2">Upstream (A) ↔ Downstream (B)</th>
                      <th className="px-3 py-2 text-right">Print</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {cableItems.map((c) => {
                      const checked = selectedCableIds.has(c.id);
                      const isActive = activeCablePreview?.id === c.id;
                      return (
                        <tr
                          key={c.id}
                          onClick={() => setPreviewId(c.id)}
                          className={`cursor-pointer transition ${
                            isActive ? "bg-cyan-500/10" : "hover:bg-slate-800/40"
                          }`}
                        >
                          <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCable(c.id)}
                            />
                          </td>
                          <td className="px-3 py-2 font-mono">
                            <div className="flex items-center gap-1.5 font-semibold text-cyan-300">
                              <span>{c.effective_label}</span>
                              {c.is_labeled && <Check className="h-3 w-3 text-emerald-400" />}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {c.cable_class} · {c.jacket_color}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-200">
                            <div>
                              A: {c.side_a_device} [{c.side_a_port}]
                            </div>
                            <div className="text-slate-400">
                              B: {c.side_b_device} [{c.side_b_port}]
                            </div>
                          </td>
                          <td
                            className="px-3 py-2 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleQuickSinglePrint(c.id)}
                              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-[11px] text-slate-200 hover:border-emerald-500/50 hover:text-emerald-200"
                            >
                              <Printer className="h-3 w-3" />
                              2-End
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Right Live Preview Pane */}
          <div className="noc-card p-4 space-y-4 xl:col-span-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Live 100mm × 60mm Thermal Preview
                </h2>
                <p className="text-[11px] text-slate-400">
                  TSC TTP-244 PRO · 203 DPI High-Contrast Vector QR
                </p>
              </div>
              {mode === "devices" && activeDevicePreview && (
                <Link
                  to={`/devices/${activeDevicePreview.id}`}
                  className="font-mono text-xs text-cyan-400 hover:underline"
                >
                  Open Device →
                </Link>
              )}
            </div>

            <div className="flex justify-center overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/90 p-4">
              {mode === "devices" && activeDevicePreview ? (
                <div className="shadow-2xl ring-1 ring-slate-700">
                  <DeviceThermalCard item={activeDevicePreview} />
                </div>
              ) : mode === "cables" && activeCablePreview ? (
                <div className="shadow-2xl ring-1 ring-slate-700">
                  <CableDualThermalCard item={activeCablePreview} foldGapMm={foldGapMm} />
                </div>
              ) : (
                <div className="py-12 text-xs text-slate-500">Select an item to preview label</div>
              )}
            </div>

            <div className="rounded-md border border-slate-800 bg-noc-bg/80 p-3 text-[11px] text-slate-400 space-y-1">
              <div className="font-semibold text-slate-200">TSC TTP-244 PRO Print Tips:</div>
              <div>
                1. Set Windows / CUPS paper size for TSC TTP-244 PRO to{" "}
                <strong className="font-mono text-slate-200">100 mm × 60 mm</strong>, margins{" "}
                <strong className="font-mono text-slate-200">None</strong>, scale{" "}
                <strong className="font-mono text-slate-200">100%</strong>.
              </div>
              <div>
                2. Cable mode prints <strong>both End A and End B stickers</strong> on a single
                100×60mm label so one label completes one physical cable.
              </div>
              <div>
                3. Want cable IDs saved permanently into NetBox first? Visit{" "}
                <Link to="/audit" className="text-cyan-400 underline">
                  Hygiene & 1G Audit
                </Link>{" "}
                to push approved labels in one click.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Actual Print Output Stream (1 page = 1 x 100mm x 60mm label) */}
      <div className="tsc-print-only">
        {mode === "devices"
          ? printDevicesList.map((d) => (
              <div key={d.id} className="tsc-label-sheet">
                <DeviceThermalCard item={d} />
              </div>
            ))
          : printCablesList.map((c) => (
              <div key={c.id} className="tsc-label-sheet">
                <CableDualThermalCard item={c} foldGapMm={foldGapMm} />
              </div>
            ))}
      </div>
    </div>
  );
}
