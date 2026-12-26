import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  Cable,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  GripVertical,
  LayoutGrid,
  Minus,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Sliders,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { CableLabelItem, DeviceFilters, DeviceLabelItem } from "../types";

type StudioMode = "devices" | "cables";
type LayoutMode = "single" | "sheet";
type PreviewTab = "label" | "sheet";
type QrPosition = "right" | "left";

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

interface SheetPreset {
  id: string;
  label: string;
  sheetWidthMm: number;
  sheetHeightMm: number;
  cols: number;
  rows: number;
  marginMm: number;
  gapMm: number;
}

const SIZE_PRESETS: LabelPreset[] = [
  { id: "100x60", label: "100 × 60 mm", widthMm: 100, heightMm: 60 },
  { id: "100x80", label: "100 × 80 mm", widthMm: 100, heightMm: 80 },
  { id: "80x50", label: "80 × 50 mm", widthMm: 80, heightMm: 50 },
  { id: "70x40", label: "70 × 40 mm", widthMm: 70, heightMm: 40 },
  { id: "60x30", label: "60 × 30 mm", widthMm: 60, heightMm: 30 },
  { id: "50x30", label: "50 × 30 mm", widthMm: 50, heightMm: 30 },
];

const SHEET_PRESETS: SheetPreset[] = [
  {
    id: "400x200",
    label: "400 × 200 mm · 2×2 (4 Large Labels)",
    sheetWidthMm: 400,
    sheetHeightMm: 200,
    cols: 2,
    rows: 2,
    marginMm: 4,
    gapMm: 4,
  },
  {
    id: "300x150",
    label: "300 × 150 mm · 3×2 (6 Labels)",
    sheetWidthMm: 300,
    sheetHeightMm: 150,
    cols: 3,
    rows: 2,
    marginMm: 4,
    gapMm: 3,
  },
  {
    id: "100x60_2x2",
    label: "100 × 60 mm · 2×2 (4 Mini Labels)",
    sheetWidthMm: 100,
    sheetHeightMm: 60,
    cols: 2,
    rows: 2,
    marginMm: 2,
    gapMm: 2,
  },
  {
    id: "a4_portrait",
    label: "A4 Portrait (210 × 297 mm)",
    sheetWidthMm: 210,
    sheetHeightMm: 297,
    cols: 2,
    rows: 4,
    marginMm: 6,
    gapMm: 4,
  },
  {
    id: "a4_landscape",
    label: "A4 Landscape (297 × 210 mm)",
    sheetWidthMm: 297,
    sheetHeightMm: 210,
    cols: 3,
    rows: 3,
    marginMm: 6,
    gapMm: 4,
  },
  {
    id: "letter",
    label: "US Letter (216 × 279 mm)",
    sheetWidthMm: 216,
    sheetHeightMm: 279,
    cols: 2,
    rows: 4,
    marginMm: 6,
    gapMm: 4,
  },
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

const FIELD_LABEL_MAP: Record<DeviceFieldKey, string> = Object.fromEntries(
  DEVICE_FIELD_OPTIONS.map((o) => [o.key, o.label])
) as Record<DeviceFieldKey, string>;

interface LabelDesignConfig {
  widthMm: number;
  heightMm: number;
  dpi: number;
  orgName: string;
  layoutMode: LayoutMode;
  sheetWidthMm: number;
  sheetHeightMm: number;
  sheetCols: number;
  sheetRows: number;
  sheetMarginMm: number;
  sheetGapMm: number;
  sheetCutGuides: boolean;
  repeatToFillSheet: boolean;
  fields: DeviceFieldKey[];
  showHeader: boolean;
  showQr: boolean;
  qrPosition: QrPosition;
  showFooterUrl: boolean;
  customFooter: string;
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
  layoutMode: "single",
  sheetWidthMm: 300,
  sheetHeightMm: 150,
  sheetCols: 3,
  sheetRows: 2,
  sheetMarginMm: 4,
  sheetGapMm: 3,
  sheetCutGuides: true,
  repeatToFillSheet: false,
  fields: ["location", "ip", "model", "rack", "serial"],
  showHeader: true,
  showQr: true,
  qrPosition: "right",
  showFooterUrl: true,
  customFooter: "",
  foldGapMm: 12,
  dualEnd: true,
  cableShowQr: true,
  cableShowPorts: true,
  cableShowClass: true,
  cableShowBrand: true,
};

const STORAGE_KEY = "pacer_label_studio_config_v4";

function loadSavedConfig(): LabelDesignConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      widthMm: Math.max(20, Math.min(600, Number(parsed.widthMm) || 100)),
      heightMm: Math.max(15, Math.min(600, Number(parsed.heightMm) || 60)),
      dpi: Math.max(72, Math.min(1200, Number(parsed.dpi) || 203)),
      sheetWidthMm: Math.max(30, Math.min(600, Number(parsed.sheetWidthMm) || 300)),
      sheetHeightMm: Math.max(20, Math.min(600, Number(parsed.sheetHeightMm) || 150)),
      sheetCols: Math.max(1, Math.min(12, Number(parsed.sheetCols) || 3)),
      sheetRows: Math.max(1, Math.min(12, Number(parsed.sheetRows) || 2)),
      sheetMarginMm: Math.max(0, Math.min(30, Number(parsed.sheetMarginMm) ?? 4)),
      sheetGapMm: Math.max(0, Math.min(20, Number(parsed.sheetGapMm) ?? 3)),
      fields: Array.isArray(parsed.fields) ? parsed.fields : DEFAULT_CONFIG.fields,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

/**
 * Given a target number of labels per sheet and the paper dimensions (mm),
 * automatically picks the cleanest (cols, rows) grid whose individual labels
 * best fill the paper with a readable ~1.5:1 landscape ratio.
 */
function computeBestGridForPaper(
  targetCount: number,
  sheetW: number,
  sheetH: number
): { cols: number; rows: number } {
  const n = Math.max(1, Math.min(24, Math.round(targetCount)));
  if (n === 1) return { cols: 1, rows: 1 };

  const targetRatio = 1.5;
  let bestCols = 1;
  let bestRows = n;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let cols = 1; cols <= Math.min(8, n); cols++) {
    const rows = Math.ceil(n / cols);
    if (rows > 8) continue;
    const waste = cols * rows - n;
    const cellRatio = (sheetW / cols) / (sheetH / rows);
    const ratioPenalty = Math.abs(Math.log(Math.max(0.2, cellRatio) / targetRatio));
    const score = ratioPenalty + waste * 0.65;
    if (score < bestScore) {
      bestScore = score;
      bestCols = cols;
      bestRows = rows;
    }
  }
  return { cols: bestCols, rows: bestRows };
}

function getEffectiveLabelSize(cfg: LabelDesignConfig): { w: number; h: number } {
  if (cfg.layoutMode === "single") {
    return { w: cfg.widthMm, h: cfg.heightMm };
  }
  const usableW = Math.max(
    20,
    cfg.sheetWidthMm - cfg.sheetMarginMm * 2 - cfg.sheetGapMm * (cfg.sheetCols - 1) - 0.4
  );
  const usableH = Math.max(
    15,
    cfg.sheetHeightMm - cfg.sheetMarginMm * 2 - cfg.sheetGapMm * (cfg.sheetRows - 1) - 0.4
  );
  return {
    w: Math.floor((usableW / cfg.sheetCols) * 10) / 10,
    h: Math.floor((usableH / cfg.sheetRows) * 10) / 10,
  };
}

function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  const size = Math.max(1, chunkSize);
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function DeviceThermalCard({
  item,
  cfg,
  widthMm,
  heightMm,
  fillParent = false,
}: {
  item: DeviceLabelItem;
  cfg: LabelDesignConfig;
  widthMm: number;
  heightMm: number;
  fillParent?: boolean;
}) {
  const siteLoc = [item.site_code, item.location_name].filter(Boolean).join(" / ") || "—";
  const rackPos = [item.rack_name, item.rack_position].filter(Boolean).join(" · ") || "—";
  const scale = Math.max(0.45, Math.min(2.6, Math.min(widthMm / 100, heightMm / 60)));
  const compact = widthMm < 75 || heightMm < 45;
  const qrSizeMm = Math.max(10, Math.min(75, Math.min(heightMm * 0.48, widthMm * 0.28)));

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
        width: fillParent ? "100%" : `${widthMm}mm`,
        height: fillParent ? "100%" : `${heightMm}mm`,
        padding: `${(1.8 * scale).toFixed(2)}mm`,
        boxSizing: "border-box",
        backgroundColor: "#ffffff",
        color: "#000000",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        overflow: "hidden",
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

        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: cfg.qrPosition === "left" ? "row-reverse" : "row",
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
  widthMm,
  heightMm,
  fillParent = false,
}: {
  item: CableLabelItem;
  cfg: LabelDesignConfig;
  widthMm: number;
  heightMm: number;
  fillParent?: boolean;
}) {
  const safeGap = Math.max(0, Math.min(Math.round(widthMm * 0.32), cfg.foldGapMm));
  const halfHeightMm = cfg.dualEnd ? (heightMm - 6) / 2 : heightMm - 4;
  const scale = Math.max(0.45, Math.min(2.4, Math.min(widthMm / 100, halfHeightMm / 27)));
  const qrSizeMm = Math.max(9, Math.min(65, halfHeightMm * 0.72));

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
        width: fillParent ? "100%" : `${widthMm}mm`,
        height: fillParent ? "100%" : `${heightMm}mm`,
        padding: "1.8mm",
        boxSizing: "border-box",
        backgroundColor: "#ffffff",
        color: "#000000",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        overflow: "hidden",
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
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<PreviewTab>("label");
  const [previewSheetIdx, setPreviewSheetIdx] = useState(0);
  const [dragFieldIdx, setDragFieldIdx] = useState<number | null>(null);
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

  const effSize = useMemo(() => getEffectiveLabelSize(cfg), [cfg]);
  const labelsPerSheet = cfg.layoutMode === "sheet" ? cfg.sheetCols * cfg.sheetRows : 1;
  const printPageW = cfg.layoutMode === "sheet" ? cfg.sheetWidthMm : cfg.widthMm;
  const printPageH = cfg.layoutMode === "sheet" ? cfg.sheetHeightMm : cfg.heightMm;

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
    const tsplW = Math.max(20, Math.min(600, effSize.w));
    const tsplH = Math.max(15, Math.min(600, effSize.h));
    if (mode === "devices") {
      api
        .getDeviceLabels({
          q: query || undefined,
          site_id: siteId || undefined,
          role_id: roleId || undefined,
          ids: preselectDevice || undefined,
          public_url: publicUrl || undefined,
          use_standard_names: useStandardNames,
          width_mm: tsplW,
          height_mm: tsplH,
          dpi: cfg.dpi,
          org_name: cfg.orgName,
          fields: cfg.fields,
          show_header: cfg.showHeader,
          show_qr: cfg.showQr,
          qr_position: cfg.qrPosition,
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
          width_mm: tsplW,
          height_mm: tsplH,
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

  const addField = (field: DeviceFieldKey) => {
    setCfg((prev) =>
      prev.fields.includes(field) ? prev : { ...prev, fields: [...prev.fields, field] }
    );
  };

  const removeField = (field: DeviceFieldKey) => {
    setCfg((prev) => ({ ...prev, fields: prev.fields.filter((f) => f !== field) }));
  };

  const moveField = (fromIdx: number, toIdx: number) => {
    setCfg((prev) => {
      if (toIdx < 0 || toIdx >= prev.fields.length || fromIdx === toIdx) return prev;
      const next = [...prev.fields];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, fields: next };
    });
  };

  const inactiveFields = DEVICE_FIELD_OPTIONS.filter((o) => !cfg.fields.includes(o.key));

  const activePresetId =
    SIZE_PRESETS.find((p) => p.widthMm === cfg.widthMm && p.heightMm === cfg.heightMm)?.id ||
    "custom";

  const activeSheetPresetId =
    SHEET_PRESETS.find(
      (p) => p.sheetWidthMm === cfg.sheetWidthMm && p.sheetHeightMm === cfg.sheetHeightMm
    )?.id || "custom";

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

  const deviceSheets = useMemo(
    () => chunkArray(printDevicesList, labelsPerSheet),
    [printDevicesList, labelsPerSheet]
  );
  const cableSheets = useMemo(
    () => chunkArray(printCablesList, labelsPerSheet),
    [printCablesList, labelsPerSheet]
  );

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
    a.download = `pacer_${mode}_${effSize.w}x${effSize.h}mm_${cfg.dpi}dpi.tspl`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printCount = mode === "devices" ? printDevicesList.length : printCablesList.length;
  const activeSheets = mode === "devices" ? deviceSheets : cableSheets;
  const sheetCount = activeSheets.length;
  const safeSheetIdx = Math.min(previewSheetIdx, Math.max(0, sheetCount - 1));
  const lastSheetCount = sheetCount > 0 ? activeSheets[sheetCount - 1].length : 0;
  const emptySlotsOnLastSheet =
    cfg.layoutMode === "sheet" && sheetCount > 0 && !cfg.repeatToFillSheet
      ? Math.max(0, labelsPerSheet - lastSheetCount)
      : 0;
  const singlePreviewScale = Math.min(
    1,
    400 / (effSize.w * 3.78),
    360 / (effSize.h * 3.78)
  );
  const sheetPreviewScale = Math.min(
    0.92,
    400 / (cfg.sheetWidthMm * 3.78),
    360 / (cfg.sheetHeightMm * 3.78)
  );

  const renderSheetGrid = (
    items: Array<DeviceLabelItem | CableLabelItem>,
    isDevice: boolean,
    isScreenPreview: boolean
  ) => {
    const slots = Array.from({ length: labelsPerSheet }, (_, i) => {
      if (i < items.length) return items[i];
      if (cfg.repeatToFillSheet && items.length > 0) return items[i % items.length];
      return null;
    });

    return (
      <div
        style={{
          width: isScreenPreview ? `${cfg.sheetWidthMm}mm` : "100%",
          height: isScreenPreview ? `${cfg.sheetHeightMm}mm` : "100%",
          padding: `${cfg.sheetMarginMm}mm`,
          boxSizing: "border-box",
          backgroundColor: "#ffffff",
          display: "grid",
          gridTemplateColumns: `repeat(${cfg.sheetCols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${cfg.sheetRows}, minmax(0, 1fr))`,
          gap: `${cfg.sheetGapMm}mm`,
          overflow: "hidden",
        }}
      >
        {slots.map((slot, idx) => (
          <div
            key={slot ? `${slot.id}-${idx}` : `empty-${idx}`}
            style={{
              width: "100%",
              height: "100%",
              minWidth: 0,
              minHeight: 0,
              border: cfg.sheetCutGuides ? "0.4px dashed #94a3b8" : "none",
              boxSizing: "border-box",
              overflow: "hidden",
              backgroundColor: slot ? "#ffffff" : isScreenPreview ? "#f8fafc" : "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {slot ? (
              isDevice ? (
                <DeviceThermalCard
                  item={slot as DeviceLabelItem}
                  cfg={cfg}
                  widthMm={effSize.w}
                  heightMm={effSize.h}
                  fillParent
                />
              ) : (
                <CableThermalCard
                  item={slot as CableLabelItem}
                  cfg={cfg}
                  widthMm={effSize.w}
                  heightMm={effSize.h}
                  fillParent
                />
              )
            ) : isScreenPreview ? (
              <span
                style={{
                  fontSize: "9pt",
                  fontFamily: "ui-monospace, monospace",
                  fontWeight: 600,
                  color: "#94a3b8",
                  letterSpacing: "0.08em",
                }}
              >
                EMPTY SLOT
              </span>
            ) : null}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div>
      <style>{`
        @media print {
          @page {
            size: ${printPageW}mm ${printPageH}mm;
            margin: 0mm;
          }
          html, body {
            width: 100% !important;
            height: 100% !important;
          }
          .tsc-print-only {
            width: 100% !important;
          }
          .tsc-label-sheet {
            width: 100vw !important;
            height: 100vh !important;
            max-width: ${printPageW}mm !important;
            max-height: ${printPageH}mm !important;
          }
        }
      `}</style>

      {/* Screen Studio Interface */}
      <div className="no-print space-y-4">
        {/* Top Title + Primary Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-cyan-400" />
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-100">
                Label &amp; QR Studio
              </h1>
              <p className="text-xs text-slate-400">
                {cfg.layoutMode === "sheet"
                  ? `${cfg.sheetWidthMm}×${cfg.sheetHeightMm}mm Sheet · ${cfg.sheetCols}×${cfg.sheetRows} (${labelsPerSheet} labels/page · ${effSize.w}×${effSize.h}mm each)`
                  : `Single Label · ${effSize.w}×${effSize.h}mm · ${cfg.dpi} DPI`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-slate-800 bg-noc-surface p-0.5 text-xs">
              <button
                type="button"
                onClick={() => switchMode("devices")}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium transition ${
                  mode === "devices"
                    ? "bg-cyan-500/20 text-cyan-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Server className="h-3.5 w-3.5" />
                Devices
              </button>
              <button
                type="button"
                onClick={() => switchMode("cables")}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium transition ${
                  mode === "cables"
                    ? "bg-cyan-500/20 text-cyan-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Cable className="h-3.5 w-3.5" />
                Cables
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadTspl}
              disabled={printCount === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-noc-surface px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/40 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              TSPL2 ({printCount})
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={printCount === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/20 px-4 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              {cfg.layoutMode === "sheet"
                ? `Print ${sheetCount} Sheet${sheetCount === 1 ? "" : "s"}`
                : `Print (${printCount})`}
            </button>
          </div>
        </div>

        {/* Clean Primary Layout Bar: Single / Multiple + Paper Size + Auto-Fill Slider / Steppers */}
        <div className="noc-card p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Step 1: Single vs Multiple Toggle */}
            <div className="inline-flex rounded-lg border border-slate-700 bg-noc-bg p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setCfg((p) => ({ ...p, layoutMode: "single" }));
                  setPreviewTab("label");
                }}
                className={`rounded-md px-3.5 py-1.5 font-medium transition ${
                  cfg.layoutMode === "single"
                    ? "bg-cyan-500/20 text-cyan-200 shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Single Label
              </button>
              <button
                type="button"
                onClick={() => {
                  setCfg((p) => ({ ...p, layoutMode: "sheet" }));
                  setPreviewTab("sheet");
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 font-medium transition ${
                  cfg.layoutMode === "sheet"
                    ? "bg-cyan-500/20 text-cyan-200 shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Multiple Labels (Sheet)
              </button>
            </div>

            {/* Step 2: Paper / Label Size */}
            {cfg.layoutMode === "single" ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={activePresetId}
                  onChange={(e) => {
                    const p = SIZE_PRESETS.find((x) => x.id === e.target.value);
                    if (p) setCfg((prev) => ({ ...prev, widthMm: p.widthMm, heightMm: p.heightMm }));
                  }}
                  className="noc-input py-1.5 text-xs"
                >
                  {SIZE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                  <option value="custom">Custom</option>
                </select>
                <div className="flex items-center gap-1 font-mono">
                  <input
                    type="number"
                    min={20}
                    max={600}
                    value={cfg.widthMm}
                    onChange={(e) =>
                      setCfg((p) => ({
                        ...p,
                        widthMm: Math.max(20, Math.min(600, Number(e.target.value) || 20)),
                      }))
                    }
                    className="noc-input w-16 py-1.5 text-center text-xs"
                    title="Width (mm)"
                  />
                  <span className="text-slate-500">×</span>
                  <input
                    type="number"
                    min={15}
                    max={600}
                    value={cfg.heightMm}
                    onChange={(e) =>
                      setCfg((p) => ({
                        ...p,
                        heightMm: Math.max(15, Math.min(600, Number(e.target.value) || 15)),
                      }))
                    }
                    className="noc-input w-16 py-1.5 text-center text-xs"
                    title="Height (mm)"
                  />
                  <span className="text-slate-500">mm</span>
                  <button
                    type="button"
                    onClick={() =>
                      setCfg((p) => ({
                        ...p,
                        widthMm: p.heightMm,
                        heightMm: p.widthMm,
                      }))
                    }
                    title="Swap Portrait / Landscape"
                    className="ml-1 rounded border border-slate-700 bg-noc-bg px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200"
                  >
                    ⇄ {cfg.widthMm >= cfg.heightMm ? "Landscape" : "Portrait"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={activeSheetPresetId}
                  onChange={(e) => {
                    const p = SHEET_PRESETS.find((x) => x.id === e.target.value);
                    if (p) {
                      setCfg((prev) => ({
                        ...prev,
                        sheetWidthMm: p.sheetWidthMm,
                        sheetHeightMm: p.sheetHeightMm,
                        sheetCols: p.cols,
                        sheetRows: p.rows,
                        sheetMarginMm: p.marginMm,
                        sheetGapMm: p.gapMm,
                      }));
                    }
                  }}
                  className="noc-input py-1.5 text-xs"
                >
                  {SHEET_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                  <option value="custom">Custom Paper</option>
                </select>
                <div className="flex items-center gap-1 font-mono">
                  <input
                    type="number"
                    min={30}
                    max={600}
                    value={cfg.sheetWidthMm}
                    onChange={(e) =>
                      setCfg((p) => ({
                        ...p,
                        sheetWidthMm: Math.max(30, Math.min(600, Number(e.target.value) || 30)),
                      }))
                    }
                    className="noc-input w-16 py-1.5 text-center text-xs"
                    title="Paper/Label Stock Width (mm)"
                  />
                  <span className="text-slate-500">×</span>
                  <input
                    type="number"
                    min={20}
                    max={600}
                    value={cfg.sheetHeightMm}
                    onChange={(e) =>
                      setCfg((p) => ({
                        ...p,
                        sheetHeightMm: Math.max(20, Math.min(600, Number(e.target.value) || 20)),
                      }))
                    }
                    className="noc-input w-16 py-1.5 text-center text-xs"
                    title="Paper/Label Stock Height (mm)"
                  />
                  <span className="text-slate-500">mm</span>
                  <button
                    type="button"
                    onClick={() =>
                      setCfg((p) => ({
                        ...p,
                        sheetWidthMm: p.sheetHeightMm,
                        sheetHeightMm: p.sheetWidthMm,
                        sheetCols: p.sheetRows,
                        sheetRows: p.sheetCols,
                      }))
                    }
                    title="Swap Portrait / Landscape"
                    className="ml-1 rounded border border-slate-700 bg-noc-bg px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200"
                  >
                    ⇄ {cfg.sheetWidthMm >= cfg.sheetHeightMm ? "Landscape" : "Portrait"}
                  </button>
                </div>
              </div>
            )}

            {/* Toggle for Advanced Fields & Printer Options */}
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                advancedOpen
                  ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-200"
                  : "border-slate-700 bg-noc-bg text-slate-300 hover:border-cyan-500/40"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              Fields &amp; DPI
              {advancedOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>

          {/* Step 3 (Multiple Labels Mode): Auto-Fill Slider + Clean Cols/Rows Steppers */}
          {cfg.layoutMode === "sheet" && (
            <div className="flex flex-wrap items-center gap-4 rounded-lg border border-cyan-500/20 bg-noc-bg/80 px-4 py-3 text-xs">
              {/* Auto-Fill Slider */}
              <div className="flex flex-1 min-w-[240px] items-center gap-3">
                <div className="flex items-center gap-1.5 whitespace-nowrap font-medium text-cyan-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Auto-Fill Sheet:</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={24}
                  step={1}
                  value={Math.min(24, labelsPerSheet)}
                  onChange={(e) => {
                    const count = Number(e.target.value);
                    const { cols, rows } = computeBestGridForPaper(
                      count,
                      cfg.sheetWidthMm,
                      cfg.sheetHeightMm
                    );
                    setCfg((p) => ({ ...p, sheetCols: cols, sheetRows: rows }));
                    setPreviewTab("sheet");
                  }}
                  className="flex-1 accent-cyan-400 cursor-pointer"
                />
                <span className="min-w-[78px] rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-center font-mono text-xs font-semibold text-cyan-200">
                  {labelsPerSheet} / page
                </span>
              </div>

              {/* Clean Cols & Rows Steppers */}
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Cols</span>
                  <div className="inline-flex items-center rounded border border-slate-700 bg-noc-surface">
                    <button
                      type="button"
                      onClick={() => setCfg((p) => ({ ...p, sheetCols: Math.max(1, p.sheetCols - 1) }))}
                      className="px-1.5 py-1 text-slate-300 hover:bg-slate-800"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-7 text-center font-mono text-xs font-semibold text-slate-100">
                      {cfg.sheetCols}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCfg((p) => ({ ...p, sheetCols: Math.min(12, p.sheetCols + 1) }))}
                      className="px-1.5 py-1 text-slate-300 hover:bg-slate-800"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Rows</span>
                  <div className="inline-flex items-center rounded border border-slate-700 bg-noc-surface">
                    <button
                      type="button"
                      onClick={() => setCfg((p) => ({ ...p, sheetRows: Math.max(1, p.sheetRows - 1) }))}
                      className="px-1.5 py-1 text-slate-300 hover:bg-slate-800"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-7 text-center font-mono text-xs font-semibold text-slate-100">
                      {cfg.sheetRows}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCfg((p) => ({ ...p, sheetRows: Math.min(12, p.sheetRows + 1) }))}
                      className="px-1.5 py-1 text-slate-300 hover:bg-slate-800"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={cfg.repeatToFillSheet}
                    onChange={(e) => setCfg((p) => ({ ...p, repeatToFillSheet: e.target.checked }))}
                  />
                  <span>Fill Empty Slots</span>
                </label>

                <span className="hidden font-mono text-[11px] text-emerald-300 xl:inline">
                  {effSize.w}×{effSize.h}mm
                </span>
              </div>
            </div>
          )}

          {/* Collapsible Advanced Panel: Drag-Reorder Fields, QR Position, Custom DPI, Branding */}
          {advancedOpen && (
            <div className="space-y-3.5 border-t border-slate-800 pt-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Org Header:</span>
                  <input
                    type="text"
                    maxLength={32}
                    value={cfg.orgName}
                    onChange={(e) => setCfg((p) => ({ ...p, orgName: e.target.value }))}
                    className="noc-input w-44 py-1 font-mono text-xs"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">DPI:</span>
                  <input
                    type="number"
                    min={72}
                    max={1200}
                    value={cfg.dpi}
                    onChange={(e) =>
                      setCfg((p) => ({
                        ...p,
                        dpi: Math.max(72, Math.min(1200, Number(e.target.value) || 203)),
                      }))
                    }
                    className="noc-input w-20 py-1 font-mono text-xs"
                  />
                  {[203, 300, 600].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setCfg((p) => ({ ...p, dpi: v }))}
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                        cfg.dpi === v
                          ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                          : "border-slate-700 bg-noc-bg text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">QR URL:</span>
                  <input
                    type="text"
                    value={publicUrl}
                    onChange={(e) => setPublicUrl(e.target.value)}
                    placeholder="https://pacer.example.com"
                    className="noc-input w-48 py-1 font-mono text-xs"
                  />
                </div>

                {cfg.layoutMode === "sheet" && (
                  <>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">Margin:</span>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={cfg.sheetMarginMm}
                        onChange={(e) =>
                          setCfg((p) => ({
                            ...p,
                            sheetMarginMm: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                          }))
                        }
                        className="noc-input w-14 py-1 font-mono text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">Gap:</span>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={cfg.sheetGapMm}
                        onChange={(e) =>
                          setCfg((p) => ({
                            ...p,
                            sheetGapMm: Math.max(0, Math.min(20, Number(e.target.value) || 0)),
                          }))
                        }
                        className="noc-input w-14 py-1 font-mono text-xs"
                      />
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                      <input
                        type="checkbox"
                        checked={cfg.sheetCutGuides}
                        onChange={(e) => setCfg((p) => ({ ...p, sheetCutGuides: e.target.checked }))}
                      />
                      <span>Cut Guides</span>
                    </label>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setCfg(DEFAULT_CONFIG)}
                  className="ml-auto inline-flex items-center gap-1 rounded border border-slate-700 bg-noc-bg px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>

              {mode === "devices" ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      Drag or click ↑↓ to reorder label fields:
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1 text-slate-300">
                        <input
                          type="checkbox"
                          checked={useStandardNames}
                          onChange={(e) => setUseStandardNames(e.target.checked)}
                        />
                        <span>Std Names</span>
                      </label>
                      <span className="text-slate-600">|</span>
                      <span className="text-[11px] text-slate-400">QR:</span>
                      {(["left", "right"] as QrPosition[]).map((pos) => (
                        <button
                          key={pos}
                          type="button"
                          onClick={() => setCfg((p) => ({ ...p, qrPosition: pos }))}
                          className={`rounded border px-2 py-0.5 text-[11px] capitalize ${
                            cfg.qrPosition === pos
                              ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                              : "border-slate-700 bg-noc-bg text-slate-400"
                          }`}
                        >
                          {pos}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {cfg.fields.map((fieldKey, idx) => (
                      <div
                        key={fieldKey}
                        draggable
                        onDragStart={() => setDragFieldIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragFieldIdx !== null) moveField(dragFieldIdx, idx);
                          setDragFieldIdx(null);
                        }}
                        onDragEnd={() => setDragFieldIdx(null)}
                        className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2 py-1 text-[11px] font-medium text-cyan-100 cursor-grab active:cursor-grabbing"
                      >
                        <GripVertical className="h-3 w-3 text-cyan-400/70" />
                        <span>{FIELD_LABEL_MAP[fieldKey]}</span>
                        <button
                          type="button"
                          onClick={() => moveField(idx, idx - 1)}
                          disabled={idx === 0}
                          className="p-0.5 text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveField(idx, idx + 1)}
                          disabled={idx === cfg.fields.length - 1}
                          className="p-0.5 text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeField(fieldKey)}
                          className="p-0.5 text-slate-300 hover:text-rose-300"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {inactiveFields.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => addField(opt.key)}
                        className="rounded-md border border-dashed border-slate-700 bg-noc-bg px-2 py-1 text-[11px] text-slate-400 hover:border-cyan-500/50 hover:text-cyan-200"
                      >
                        + {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                      <input
                        type="checkbox"
                        checked={cfg.showHeader}
                        onChange={(e) => setCfg((p) => ({ ...p, showHeader: e.target.checked }))}
                      />
                      <span>Header</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                      <input
                        type="checkbox"
                        checked={cfg.showQr}
                        onChange={(e) => setCfg((p) => ({ ...p, showQr: e.target.checked }))}
                      />
                      <span>QR Code</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                      <input
                        type="checkbox"
                        checked={cfg.showFooterUrl}
                        onChange={(e) => setCfg((p) => ({ ...p, showFooterUrl: e.target.checked }))}
                      />
                      <span>Footer URL</span>
                    </label>
                    <input
                      type="text"
                      maxLength={64}
                      value={cfg.customFooter}
                      onChange={(e) => setCfg((p) => ({ ...p, customFooter: e.target.value }))}
                      placeholder="Custom footer note (optional)"
                      className="noc-input flex-1 min-w-[200px] py-1 text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={cfg.dualEnd}
                      onChange={(e) => setCfg((p) => ({ ...p, dualEnd: e.target.checked }))}
                    />
                    <span>Dual-End (2×)</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={cfg.cableShowQr}
                      onChange={(e) => setCfg((p) => ({ ...p, cableShowQr: e.target.checked }))}
                    />
                    <span>QR</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={cfg.cableShowPorts}
                      onChange={(e) => setCfg((p) => ({ ...p, cableShowPorts: e.target.checked }))}
                    />
                    <span>Ports</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={cfg.cableShowClass}
                      onChange={(e) => setCfg((p) => ({ ...p, cableShowClass: e.target.checked }))}
                    />
                    <span>Class</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={cfg.cableShowBrand}
                      onChange={(e) => setCfg((p) => ({ ...p, cableShowBrand: e.target.checked }))}
                    />
                    <span>Brand</span>
                  </label>
                  <div className="flex items-center gap-2">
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
                  : "Search cable ID, switch, port..."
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
                placeholder="Site code (e.g. HQ, F1)..."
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

        {/* Split Workspace: Queue (Left) + Live Preview (Right) */}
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
                  Generating QR vectors &amp; labels...
                </div>
              ) : mode === "devices" ? (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-800 bg-noc-elevated font-mono text-[11px] uppercase text-slate-400">
                    <tr>
                      <th className="w-8 px-3 py-2" />
                      <th className="px-3 py-2">Hostname</th>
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
                              <div className="text-[10px] text-slate-400">Std: {d.suggested_name}</div>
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
                          <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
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
                          <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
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
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  {previewTab === "sheet" && cfg.layoutMode === "sheet"
                    ? `Sheet Preview (${cfg.sheetWidthMm}×${cfg.sheetHeightMm}mm · ${cfg.sheetCols}×${cfg.sheetRows})`
                    : `Label Preview (${effSize.w}×${effSize.h}mm)`}
                </h2>
                <p className="text-[11px] text-slate-400">
                  {cfg.dpi} DPI ({(cfg.dpi / 25.4).toFixed(1)} dots/mm)
                </p>
              </div>

              <div className="flex items-center gap-2">
                {cfg.layoutMode === "sheet" && (
                  <div className="inline-flex rounded border border-slate-700 bg-noc-bg p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setPreviewTab("label")}
                      className={`rounded px-2 py-0.5 ${
                        previewTab === "label" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400"
                      }`}
                    >
                      1 Label
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTab("sheet")}
                      className={`rounded px-2 py-0.5 ${
                        previewTab === "sheet" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400"
                      }`}
                    >
                      Sheet ({labelsPerSheet})
                    </button>
                  </div>
                )}
                {mode === "devices" && activeDevicePreview && (
                  <Link
                    to={`/devices/${activeDevicePreview.id}`}
                    className="font-mono text-xs text-cyan-400 hover:underline"
                  >
                    Open →
                  </Link>
                )}
              </div>
            </div>

            {cfg.layoutMode === "sheet" && previewTab === "sheet" && sheetCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-noc-bg/80 px-3 py-1.5 text-[11px]">
                <span className="font-mono text-slate-300">
                  {printCount} {mode === "devices" ? "device" : "cable"}
                  {printCount === 1 ? "" : "s"} →{" "}
                  <strong className="text-cyan-300">
                    {sheetCount} page{sheetCount === 1 ? "" : "s"}
                  </strong>
                  {emptySlotsOnLastSheet > 0 && (
                    <span className="text-amber-300">
                      {" "}
                      ({emptySlotsOnLastSheet} empty slot{emptySlotsOnLastSheet === 1 ? "" : "s"} on
                      P{sheetCount})
                    </span>
                  )}
                </span>
                {sheetCount > 1 && (
                  <div className="flex items-center gap-1">
                    {activeSheets.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setPreviewSheetIdx(i)}
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                          safeSheetIdx === i
                            ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                            : "border-slate-700 bg-noc-surface text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        P{i + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-center overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/90 p-4">
              {cfg.layoutMode === "sheet" && previewTab === "sheet" ? (
                printCount > 0 ? (
                  <div
                    style={{
                      width: `${Math.round(cfg.sheetWidthMm * 3.78 * sheetPreviewScale)}px`,
                      height: `${Math.round(cfg.sheetHeightMm * 3.78 * sheetPreviewScale)}px`,
                      overflow: "hidden",
                    }}
                    className="shadow-2xl ring-1 ring-slate-700"
                  >
                    <div
                      style={{
                        transform: `scale(${sheetPreviewScale})`,
                        transformOrigin: "top left",
                      }}
                    >
                      {mode === "devices"
                        ? renderSheetGrid(deviceSheets[safeSheetIdx] || [], true, true)
                        : renderSheetGrid(cableSheets[safeSheetIdx] || [], false, true)}
                    </div>
                  </div>
                ) : (
                  <div className="py-12 text-xs text-slate-500">Select items to preview sheet</div>
                )
              ) : mode === "devices" && activeDevicePreview ? (
                <div
                  style={{
                    width: `${Math.round(effSize.w * 3.78 * singlePreviewScale)}px`,
                    height: `${Math.round(effSize.h * 3.78 * singlePreviewScale)}px`,
                    overflow: "hidden",
                  }}
                  className="shadow-2xl ring-1 ring-slate-700"
                >
                  <div
                    style={{
                      transform: `scale(${singlePreviewScale})`,
                      transformOrigin: "top left",
                    }}
                  >
                    <DeviceThermalCard
                      item={activeDevicePreview}
                      cfg={cfg}
                      widthMm={effSize.w}
                      heightMm={effSize.h}
                    />
                  </div>
                </div>
              ) : mode === "cables" && activeCablePreview ? (
                <div
                  style={{
                    width: `${Math.round(effSize.w * 3.78 * singlePreviewScale)}px`,
                    height: `${Math.round(effSize.h * 3.78 * singlePreviewScale)}px`,
                    overflow: "hidden",
                  }}
                  className="shadow-2xl ring-1 ring-slate-700"
                >
                  <div
                    style={{
                      transform: `scale(${singlePreviewScale})`,
                      transformOrigin: "top left",
                    }}
                  >
                    <CableThermalCard
                      item={activeCablePreview}
                      cfg={cfg}
                      widthMm={effSize.w}
                      heightMm={effSize.h}
                    />
                  </div>
                </div>
              ) : (
                <div className="py-12 text-xs text-slate-500">Select an item to preview label</div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Actual Print Output Stream */}
      <div className="tsc-print-only">
        {cfg.layoutMode === "sheet"
          ? mode === "devices"
            ? deviceSheets.map((sheetItems, idx) => (
                <div key={`dev-sheet-${idx}`} className="tsc-label-sheet">
                  {renderSheetGrid(sheetItems, true, false)}
                </div>
              ))
            : cableSheets.map((sheetItems, idx) => (
                <div key={`cab-sheet-${idx}`} className="tsc-label-sheet">
                  {renderSheetGrid(sheetItems, false, false)}
                </div>
              ))
          : mode === "devices"
            ? printDevicesList.map((d) => (
                <div key={d.id} className="tsc-label-sheet">
                  <DeviceThermalCard item={d} cfg={cfg} widthMm={effSize.w} heightMm={effSize.h} fillParent />
                </div>
              ))
            : printCablesList.map((c) => (
                <div key={c.id} className="tsc-label-sheet">
                  <CableThermalCard item={c} cfg={cfg} widthMm={effSize.w} heightMm={effSize.h} fillParent />
                </div>
              ))}
      </div>
    </div>
  );
}
