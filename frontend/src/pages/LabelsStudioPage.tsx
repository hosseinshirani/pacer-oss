import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Cable,
  Check,
  Download,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Sliders,
} from "lucide-react";
import { api } from "../api/client";
import type { CableLabelItem, DeviceFilters, DeviceLabelItem } from "../types";

type StudioMode = "devices" | "cables";

type DeviceFieldKey =
  | "location"
  | "ip"
  | "model"
  | "rack"
  | "serial"
  | "asset_tag"
  | "site"
  | "status";

interface LabelPreset {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
}

const SIZE_PRESETS: LabelPreset[] = [
  { id: "100x60", label: "100 × 60 mm (Standard / Dual Cable)", widthMm: 100, heightMm: 60 },
  { id: "100x80", label: "100 × 80 mm (Large Server / Rack)", widthMm: 100, heightMm: 80 },
  { id: "80x50", label: "80 × 50 mm (Medium Asset)", widthMm: 80, heightMm: 50 },
  { id: "70x40", label: "70 × 40 mm (Compact Switch)", widthMm: 70, heightMm: 40 },
  { id: "60x30", label: "60 × 30 mm (Mini / Single Cable)", widthMm: 60, heightMm: 30 },
  { id: "50x30", label: "50 × 30 mm (Micro Asset)", widthMm: 50, heightMm: 30 },
];

const DEVICE_FIELD_OPTIONS: Array<{ key: DeviceFieldKey; label: string }> = [
  { key: "location", label: "Location" },
  { key: "ip", label: "IP Address" },
  { key: "model", label: "Hardware Model" },
  { key: "rack", label: "Rack & U-Pos" },
  { key: "serial", label: "Serial Number" },
  { key: "asset_tag", label: "Asset Tag" },
  { key: "site", label: "Site Name" },
  { key: "status", label: "Status" },
];

interface LabelDesignConfig {
  widthMm: number;
  heightMm: number;
  dpi: number;
  orgName: string;
  // Device fields
  fields: DeviceFieldKey[];
  showHeader: boolean;
  showQr: boolean;
  showFooterUrl: boolean;
  customFooter: string;
  // Cable fields
  foldGapMm: number;
  dualEnd: boolean;
  cableShowQr: boolean;
  cableShowPorts: boolean;
  cableShowClass: boolean;
  cableShowBrand: boolean;
}

const DEFAULT_CONFIG: LabelDesignConfig = {
  widthMm: 100,
  heightMm: 60,
  dpi: 203,
  orgName: "PACER NOC",
  fields: ["location", "ip", "model", "rack", "serial"],
  showHeader: true,
  showQr: true,
  showFooterUrl: true,
  customFooter: "",
  foldGapMm: 12,
  dualEnd: true,
  cableShowQr: true,
  cableShowPorts: true,
  cableShowClass: true,
  cableShowBrand: true,
};

const STORAGE_KEY = "pacer_label_studio_config_v2";

function loadSavedConfig(): LabelDesignConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      widthMm: Math.max(30, Math.min(150, Number(parsed.widthMm) || 100)),
      heightMm: Math.max(20, Math.min(120, Number(parsed.heightMm) || 60)),
      dpi: Number(parsed.dpi) === 300 ? 300 : 203,
      fields: Array.isArray(parsed.fields) ? parsed.fields : DEFAULT_CONFIG.fields,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function DeviceThermalCard({
  item,
  cfg,
}: {
  item: DeviceLabelItem;
  cfg: LabelDesignConfig;
}) {
  const siteLoc = [item.site_code, item.location_name].filter(Boolean).join(" / ") || "—";
  const rackPos = [item.rack_name, item.rack_position].filter(Boolean).join(" · ") || "—";
  const scale = Math.max(0.55, Math.min(1.25, Math.min(cfg.widthMm / 100, cfg.heightMm / 60)));
  const compact = cfg.widthMm < 75 || cfg.heightMm < 45;
  const qrSizeMm = Math.max(12, Math.min(34, Math.min(cfg.heightMm * 0.48, cfg.widthMm * 0.28)));

  const fieldTextMap: Record<DeviceFieldKey, string> = {
    location: `LOC : ${siteLoc}`,
    ip: `IP  : ${item.primary_ip4 || "N/A"}`,
    model: `HW  : ${item.hardware_model || "Unspecified"}`,
    rack: `RACK: ${rackPos}`,
    serial: `S/N : ${item.serial || item.asset_tag || `#${item.id}`}`,
    asset_tag: `TAG : ${item.asset_tag || "—"}`,
    site: `SITE: ${item.site_name || item.site_code || "—"}`,
    status: `STAT: ${(item.status || "active").toUpperCase()}`,
  };

  const footerLine = cfg.customFooter.trim() || (cfg.showFooterUrl ? item.qr_url : "");

  return (
    <div
      style={{
        width: `${cfg.widthMm}mm`,
        height: `${cfg.heightMm}mm`,
        padding: `${(2.2 * scale).toFixed(2)}mm`,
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
          border: `${(1.5 * Math.max(0.7, scale)).toFixed(1)}px solid #000000`,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          overflow: "hidden",
        }}
      >
        {/* Top Brand Bar */}
        {cfg.showHeader && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderBottom: "1.4px solid #000000",
              padding: `${(1.0 * scale).toFixed(2)}mm ${(2.0 * scale).toFixed(2)}mm`,
              backgroundColor: "#000000",
              color: "#ffffff",
              fontSize: `${(8.2 * scale).toFixed(1)}pt`,
              fontWeight: 700,
              letterSpacing: "0.04em",
              gap: "1mm",
            }}
          >
            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {(cfg.orgName || "PACER NOC").toUpperCase()}
            </span>
            {!compact && (
              <span style={{ whiteSpace: "nowrap" }}>
                {(item.role_name || "DEVICE").toUpperCase()}
              </span>
            )}
          </div>
        )}

        {/* Main Content + QR */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: `${(1.5 * scale).toFixed(2)}mm ${(2.0 * scale).toFixed(2)}mm`,
            gap: `${(1.8 * scale).toFixed(2)}mm`,
            overflow: "hidden",
          }}
        >
          <div style={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
            <div
              style={{
                fontSize: `${(13.0 * scale).toFixed(1)}pt`,
                fontWeight: 800,
                lineHeight: 1.12,
                wordBreak: "break-all",
                marginBottom: `${(1.2 * scale).toFixed(2)}mm`,
              }}
            >
              {item.display_hostname}
            </div>
            <div
              style={{
                fontSize: `${(7.6 * scale).toFixed(1)}pt`,
                lineHeight: 1.32,
                fontWeight: 600,
              }}
            >
              {cfg.fields.map((key) => (
                <div
                  key={key}
                  style={{
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {fieldTextMap[key]}
                </div>
              ))}
            </div>
          </div>

          {cfg.showQr && (
            <div
              style={{
                width: `${(qrSizeMm + 1.5).toFixed(1)}mm`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                flexShrink: 0,
              }}
            >
              <div
                className="tsc-qr-box"
                style={{ width: `${qrSizeMm.toFixed(1)}mm`, height: `${qrSizeMm.toFixed(1)}mm` }}
                dangerouslySetInnerHTML={{ __html: item.qr_svg }}
              />
              {!compact && (
                <span
                  style={{
                    fontSize: `${(6.0 * scale).toFixed(1)}pt`,
                    fontWeight: 700,
                    marginTop: "0.5mm",
                  }}
                >
                  SCAN IN PACER
                </span>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {footerLine && (
          <div
            style={{
              borderTop: "1px solid #000000",
              padding: `${(0.8 * scale).toFixed(2)}mm ${(2.0 * scale).toFixed(2)}mm`,
              fontSize: `${(6.3 * scale).toFixed(1)}pt`,
              fontWeight: 600,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {footerLine}
          </div>
        )}
      </div>
    </div>
  );
}

function CableThermalCard({
  item,
  cfg,
}: {
  item: CableLabelItem;
  cfg: LabelDesignConfig;
}) {
  const safeGap = Math.max(0, Math.min(Math.round(cfg.widthMm * 0.32), cfg.foldGapMm));
  const halfHeightMm = cfg.dualEnd ? (cfg.heightMm - 6) / 2 : cfg.heightMm - 4;
  const scale = Math.max(0.55, Math.min(1.15, Math.min(cfg.widthMm / 100, halfHeightMm / 27)));
  const qrSizeMm = Math.max(10, Math.min(24, halfHeightMm * 0.72));

  const renderHalf = (endTag: "END A" | "END B" | "CABLE") => (
    <div
      style={{
        width: "100%",
        height: `${halfHeightMm.toFixed(1)}mm`,
        border: "1.4px solid #000000",
        boxSizing: "border-box",
        display: "flex",
        alignItems: "stretch",
        justifyContent: "space-between",
        padding: `${(0.7 * scale).toFixed(2)}mm ${(1.3 * scale).toFixed(2)}mm`,
        overflow: "hidden",
      }}
    >
      {/* Left Wing */}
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
            paddingBottom: "0.4mm",
            gap: "1mm",
          }}
        >
          <span
            style={{
              fontSize: `${(10.0 * scale).toFixed(1)}pt`,
              fontWeight: 800,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {item.effective_label}
          </span>
          {cfg.cableShowClass && (
            <span
              style={{
                fontSize: `${(5.8 * scale).toFixed(1)}pt`,
                fontWeight: 700,
                backgroundColor: "#000000",
                color: "#ffffff",
                padding: "0.2mm 0.9mm",
                whiteSpace: "nowrap",
              }}
            >
              {item.cable_class} · {endTag}
            </span>
          )}
        </div>

        <div style={{ fontSize: `${(6.6 * scale).toFixed(1)}pt`, fontWeight: 700, lineHeight: 1.28 }}>
          <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            A: {item.side_a_device}
            {cfg.cableShowPorts ? ` [${item.side_a_port}]` : ""}
          </div>
          <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            B: {item.side_b_device}
            {cfg.cableShowPorts ? ` [${item.side_b_port}]` : ""}
          </div>
        </div>
        {cfg.cableShowBrand && (
          <div
            style={{
              fontSize: `${(5.6 * scale).toFixed(1)}pt`,
              fontWeight: 600,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {(cfg.orgName || "PACER NOC").toUpperCase()} · {item.jacket_color} · #{item.id}
          </div>
        )}
      </div>

      {/* Center Blank Fold Zone */}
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

      {/* Right Wing */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingLeft: "1.2mm",
          gap: "1.2mm",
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
            padding: "0.4mm 0",
          }}
        >
          <div>
            <div
              style={{
                fontSize: `${(9.0 * scale).toFixed(1)}pt`,
                fontWeight: 800,
                lineHeight: 1.1,
                wordBreak: "break-all",
              }}
            >
              {item.effective_label}
            </div>
            {cfg.cableShowClass && (
              <div style={{ fontSize: `${(6.2 * scale).toFixed(1)}pt`, fontWeight: 700, marginTop: "0.6mm" }}>
                {item.cable_class} · {endTag}
              </div>
            )}
          </div>
          <div style={{ fontSize: `${(5.6 * scale).toFixed(1)}pt`, fontWeight: 700, lineHeight: 1.2 }}>
            SCAN QR
            <br />
            IN PACER
          </div>
        </div>

        {cfg.cableShowQr && (
          <div
            className="tsc-qr-box"
            style={{
              width: `${qrSizeMm.toFixed(1)}mm`,
              height: `${qrSizeMm.toFixed(1)}mm`,
              flexShrink: 0,
            }}
            dangerouslySetInnerHTML={{ __html: item.qr_svg }}
          />
        )}
      </div>
    </div>
  );

  return (
    <div
      style={{
        width: `${cfg.widthMm}mm`,
        height: `${cfg.heightMm}mm`,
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
      {cfg.dualEnd ? (
        <>
          {renderHalf("END A")}
          <div
            style={{
              borderTop: "1px dashed #000000",
              textAlign: "center",
              fontSize: "5.2pt",
              lineHeight: "1.6mm",
              fontWeight: 700,
              whiteSpace: "nowrap",
              overflow: "hidden",
            }}
          >
            ✂ CUT HERE · FOLD AT CENTER ({safeGap}mm GAP)
          </div>
          {renderHalf("END B")}
        </>
      ) : (
        renderHalf("CABLE")
      )}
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
  const [designOpen, setDesignOpen] = useState(true);
  const [cfg, setCfg] = useState<LabelDesignConfig>(loadSavedConfig);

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
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // ignore storage quota errors
    }
  }, [cfg]);

  useEffect(() => {
    api
      .getAuthConfig()
      .then((authCfg) => setPublicUrl(authCfg.public_url))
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
          width_mm: cfg.widthMm,
          height_mm: cfg.heightMm,
          dpi: cfg.dpi,
          org_name: cfg.orgName,
          fields: cfg.fields,
          show_header: cfg.showHeader,
          show_qr: cfg.showQr,
          show_footer_url: cfg.showFooterUrl,
          custom_footer: cfg.customFooter,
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
          fold_gap_mm: cfg.foldGapMm,
          width_mm: cfg.widthMm,
          height_mm: cfg.heightMm,
          dpi: cfg.dpi,
          org_name: cfg.orgName,
          show_qr: cfg.cableShowQr,
          show_ports: cfg.cableShowPorts,
          show_class: cfg.cableShowClass,
          show_brand: cfg.cableShowBrand,
          dual_end: cfg.dualEnd,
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
    const timer = window.setTimeout(() => {
      loadData();
    }, 150);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mode,
    query,
    siteId,
    roleId,
    siteCode,
    cableClass,
    unlabeledOnly,
    useStandardNames,
    publicUrl,
    preselectDevice,
    cfg,
  ]);

  const switchMode = (next: StudioMode) => {
    setMode(next);
    setPreviewId(null);
    setSearchParams({ mode: next });
  };

  const toggleField = (field: DeviceFieldKey) => {
    setCfg((prev) => {
      const exists = prev.fields.includes(field);
      const nextFields = exists
        ? prev.fields.filter((f) => f !== field)
        : [...prev.fields, field];
      return { ...prev, fields: nextFields };
    });
  };

  const activePresetId =
    SIZE_PRESETS.find((p) => p.widthMm === cfg.widthMm && p.heightMm === cfg.heightMm)?.id ||
    "custom";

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

  const printDevicesList =
    selectedDevices.length > 0 ? selectedDevices : activeDevicePreview ? [activeDevicePreview] : [];
  const printCablesList =
    selectedCables.length > 0 ? selectedCables : activeCablePreview ? [activeCablePreview] : [];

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
    a.download = `pacer_${mode}_${cfg.widthMm}x${cfg.heightMm}mm_${cfg.dpi}dpi.tspl`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printCount = mode === "devices" ? printDevicesList.length : printCablesList.length;

  return (
    <div>
      {/* Dynamic Print Page Size matching the selected label width × height */}
      <style>{`
        @media print {
          @page { size: ${cfg.widthMm}mm ${cfg.heightMm}mm; margin: 0mm; }
          html, body { width: ${cfg.widthMm}mm !important; }
          .tsc-label-sheet { width: ${cfg.widthMm}mm !important; height: ${cfg.heightMm}mm !important; }
        }
      `}</style>

      {/* Screen Studio Interface (hidden when printing) */}
      <div className="no-print space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-cyan-400" />
              <h1 className="text-xl font-semibold tracking-tight text-slate-100">
                Customizable Label &amp; QR Studio ({cfg.widthMm}×{cfg.heightMm}mm · {cfg.dpi} DPI)
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Design custom-sized asset tags &amp; fold-over cable stickers with selectable NetBox
              data fields, vector QR codes, and native TSPL2 export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDesignOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium ${
                designOpen
                  ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-200"
                  : "border-slate-700 bg-noc-surface text-slate-300 hover:border-cyan-500/40"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              {designOpen ? "Hide Designer" : "Customize Size & Fields"}
            </button>
            <button
              type="button"
              onClick={handleDownloadTspl}
              disabled={printCount === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-noc-surface px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/40 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              Export TSPL2 ({printCount})
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={printCount === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/20 px-4 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print {cfg.widthMm}×{cfg.heightMm}mm ({printCount})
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
              Device Asset Labels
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
              Cable Flag Stickers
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
            {mode === "devices" && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                <input
                  type="checkbox"
                  checked={useStandardNames}
                  onChange={(e) => setUseStandardNames(e.target.checked)}
                  className="rounded border-slate-600 bg-noc-bg text-cyan-500"
                />
                <span>Use Suggested Standard Hostnames</span>
              </label>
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

        {/* Customizable Label Designer Panel (Sizes, DPI, Brand, Fields) */}
        {designOpen && (
          <div className="noc-card p-4 space-y-3.5 border-cyan-500/20">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <Sliders className="h-3.5 w-3.5" />
                Label Size, Printer DPI &amp; Data Fields Designer
              </div>
              <button
                type="button"
                onClick={() => setCfg(DEFAULT_CONFIG)}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-noc-bg px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Defaults
              </button>
            </div>

            {/* Row 1: Size Preset, Custom W/H, DPI, Brand Header */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 text-xs">
              <div className="lg:col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">Label Stock Preset</label>
                <select
                  value={activePresetId}
                  onChange={(e) => {
                    const preset = SIZE_PRESETS.find((p) => p.id === e.target.value);
                    if (preset) {
                      setCfg((prev) => ({
                        ...prev,
                        widthMm: preset.widthMm,
                        heightMm: preset.heightMm,
                      }));
                    }
                  }}
                  className="noc-input w-full py-1.5 text-xs"
                >
                  {SIZE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                  <option value="custom">Custom Dimensions ({cfg.widthMm}×{cfg.heightMm}mm)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Width (mm)</label>
                <input
                  type="number"
                  min={30}
                  max={150}
                  value={cfg.widthMm}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      widthMm: Math.max(30, Math.min(150, Number(e.target.value) || 30)),
                    }))
                  }
                  className="noc-input w-full py-1.5 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Height (mm)</label>
                <input
                  type="number"
                  min={20}
                  max={120}
                  value={cfg.heightMm}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      heightMm: Math.max(20, Math.min(120, Number(e.target.value) || 20)),
                    }))
                  }
                  className="noc-input w-full py-1.5 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Printer DPI</label>
                <select
                  value={cfg.dpi}
                  onChange={(e) => setCfg((prev) => ({ ...prev, dpi: Number(e.target.value) }))}
                  className="noc-input w-full py-1.5 font-mono text-xs"
                >
                  <option value={203}>203 DPI (8 dots/mm)</option>
                  <option value={300}>300 DPI (12 dots/mm)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Header / Org Name</label>
                <input
                  type="text"
                  maxLength={32}
                  value={cfg.orgName}
                  onChange={(e) => setCfg((prev) => ({ ...prev, orgName: e.target.value }))}
                  placeholder="PACER NOC"
                  className="noc-input w-full py-1.5 font-mono text-xs"
                />
              </div>
            </div>

            {/* Row 2: Mode-specific Data Field Toggles */}
            {mode === "devices" ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-400 mr-1">Data Fields:</span>
                  {DEVICE_FIELD_OPTIONS.map((opt) => {
                    const active = cfg.fields.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => toggleField(opt.key)}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                          active
                            ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                            : "border-slate-700 bg-noc-bg text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {active ? "✓ " : "+ "}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={cfg.showHeader}
                      onChange={(e) => setCfg((p) => ({ ...p, showHeader: e.target.checked }))}
                    />
                    <span>Show Header Bar</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={cfg.showQr}
                      onChange={(e) => setCfg((p) => ({ ...p, showQr: e.target.checked }))}
                    />
                    <span>Show QR Code</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={cfg.showFooterUrl}
                      onChange={(e) => setCfg((p) => ({ ...p, showFooterUrl: e.target.checked }))}
                    />
                    <span>Show Footer URL</span>
                  </label>
                  <div className="flex flex-1 min-w-[220px] items-center gap-2">
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">
                      Custom Footer:
                    </span>
                    <input
                      type="text"
                      maxLength={64}
                      value={cfg.customFooter}
                      onChange={(e) => setCfg((p) => ({ ...p, customFooter: e.target.value }))}
                      placeholder="Optional custom note (overrides footer URL)"
                      className="noc-input flex-1 py-1 text-xs"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={cfg.dualEnd}
                    onChange={(e) => setCfg((p) => ({ ...p, dualEnd: e.target.checked }))}
                  />
                  <span>Dual-End (2× per label)</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={cfg.cableShowQr}
                    onChange={(e) => setCfg((p) => ({ ...p, cableShowQr: e.target.checked }))}
                  />
                  <span>Show QR</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={cfg.cableShowPorts}
                    onChange={(e) => setCfg((p) => ({ ...p, cableShowPorts: e.target.checked }))}
                  />
                  <span>Show Ports [A/B]</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={cfg.cableShowClass}
                    onChange={(e) => setCfg((p) => ({ ...p, cableShowClass: e.target.checked }))}
                  />
                  <span>Show Class Badge</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={cfg.cableShowBrand}
                    onChange={(e) => setCfg((p) => ({ ...p, cableShowBrand: e.target.checked }))}
                  />
                  <span>Show Brand Footer</span>
                </label>
                <div className="flex items-center gap-2 rounded-md border border-slate-800 bg-noc-bg px-2.5 py-1">
                  <span className="font-mono text-[11px] text-cyan-300">
                    Fold Gap: {cfg.foldGapMm}mm
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={22}
                    step={1}
                    value={cfg.foldGapMm}
                    onChange={(e) => setCfg((p) => ({ ...p, foldGapMm: Number(e.target.value) }))}
                    className="w-24 accent-cyan-400"
                  />
                </div>
              </div>
            )}
          </div>
        )}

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
              <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-slate-300">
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

        {/* Split Workspace: Table Queue (Left) + Live WYSIWYG Thermal Preview (Right) */}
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
                  Generating QR vectors &amp; custom thermal labels...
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
                              {cfg.dualEnd ? "2-End" : "1×"}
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
                  Live {cfg.widthMm}mm × {cfg.heightMm}mm Thermal Preview
                </h2>
                <p className="text-[11px] text-slate-400">
                  {cfg.dpi} DPI High-Contrast Vector QR · TSPL2 Synchronized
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
                  <DeviceThermalCard item={activeDevicePreview} cfg={cfg} />
                </div>
              ) : mode === "cables" && activeCablePreview ? (
                <div className="shadow-2xl ring-1 ring-slate-700">
                  <CableThermalCard item={activeCablePreview} cfg={cfg} />
                </div>
              ) : (
                <div className="py-12 text-xs text-slate-500">Select an item to preview label</div>
              )}
            </div>

            <div className="rounded-md border border-slate-800 bg-noc-bg/80 p-3 text-[11px] text-slate-400 space-y-1">
              <div className="font-semibold text-slate-200">Thermal Printer Calibration Tips:</div>
              <div>
                1. Set your thermal printer paper size to{" "}
                <strong className="font-mono text-slate-200">
                  {cfg.widthMm} mm × {cfg.heightMm} mm
                </strong>
                , margins <strong className="font-mono text-slate-200">None</strong>, scale{" "}
                <strong className="font-mono text-slate-200">100%</strong>.
              </div>
              <div>
                2. Or click <strong>Export TSPL2</strong> to send raw thermal commands directly to
                TSC / compatible 203 or 300 DPI printers with exact dot coordinates.
              </div>
              <div>
                3. Want cable IDs saved permanently into NetBox first? Visit{" "}
                <Link to="/audit" className="text-cyan-400 underline">
                  Hygiene &amp; 1G Audit
                </Link>{" "}
                to push approved labels in one click.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Actual Print Output Stream (1 page = 1 x configured label size) */}
      <div className="tsc-print-only">
        {mode === "devices"
          ? printDevicesList.map((d) => (
              <div key={d.id} className="tsc-label-sheet">
                <DeviceThermalCard item={d} cfg={cfg} />
              </div>
            ))
          : printCablesList.map((c) => (
              <div key={c.id} className="tsc-label-sheet">
                <CableThermalCard item={c} cfg={cfg} />
              </div>
            ))}
      </div>
    </div>
  );
}
