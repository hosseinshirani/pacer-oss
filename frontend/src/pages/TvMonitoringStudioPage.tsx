import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  LogOut,
  Maximize2,
  Minimize2,
  Plug,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Sparkles,
  Trash2,
  Tv,
} from "lucide-react";
import { api, hasPermission } from "../api/client";
import {
  DonutBreakdownChart,
  HorizontalBarChart,
  RadialGauge,
  SparklineAreaChart,
  VerticalColumnChart,
} from "../components/MonitoringCharts";
import type {
  BulkPingResponse,
  FloorPlanDetail,
  LiveBoardPayload,
  MonitoringBoard,
  MonitoringWidget,
  PacerUser,
  ZabbixItem,
  ZabbixTestResult,
} from "../types";

interface TvMonitoringStudioPageProps {
  user?: PacerUser | null;
  onLogout?: () => void;
}

const RESOLUTION_PRESETS: Array<{ id: string; label: string; w: number; h: number }> = [
  { id: "fit_screen", label: "Auto Fit TV Screen (Recommended)", w: 0, h: 0 },
  { id: "4k_100in", label: '100" Samsung 4K UHD (3840×2160)', w: 3840, h: 2160 },
  { id: "1080p", label: "Full HD TV (1920×1080)", w: 1920, h: 1080 },
  { id: "720p", label: "HD TV (1280×720)", w: 1280, h: 720 },
  { id: "ultrawide", label: "Ultrawide Wallboard (2560×1080)", w: 2560, h: 1080 },
  { id: "portrait", label: "Vertical Lobby Signage (1080×1920)", w: 1080, h: 1920 },
  { id: "custom", label: "Custom Resolution (px)", w: 1920, h: 1080 },
];

const WIDGET_TYPES: Array<{ type: MonitoringWidget["type"]; label: string; defaultSpan: number }> = [
  { type: "kpi_banner", label: "Giant KPI Health Banner + Radial Gauge", defaultSpan: 12 },
  { type: "zabbix_category_cards", label: "Live Category Wall (CCTVs · Printers · Switches · Servers)", defaultSpan: 12 },
  { type: "live_trend_charts", label: "Live Telemetry Trend Sparklines (Health · RTT · Alerts)", defaultSpan: 8 },
  { type: "severity_health_charts", label: "Host Health Donut & Alert Severity Bar Chart", defaultSpan: 4 },
  { type: "zabbix_host_matrix", label: "Individual Devices Wall (All / CCTVs / Printers / Group)", defaultSpan: 6 },
  { type: "zabbix_incident_log", label: "Live Zabbix Last Incident Log (Open & Resolved)", defaultSpan: 6 },
  { type: "zabbix_problems", label: "Live Zabbix Active Alerts & Problems Feed", defaultSpan: 6 },
  { type: "zabbix_top_metrics", label: "Top Zabbix CPU / RAM / RTT / Traffic Bar Chart", defaultSpan: 6 },
  { type: "zabbix_custom_metric", label: "Custom Zabbix Item / Metric Gauges", defaultSpan: 6 },
  { type: "pacer_ping_watch", label: "Pacer Live ICMP Latency Chart & Watchlist", defaultSpan: 6 },
  { type: "floorplan_live", label: "Live Campus Floor Plan Overlay", defaultSpan: 6 },
  { type: "site_breakdown", label: "Campus Site Donut & Role Bar Diagrams", defaultSpan: 12 },
];

const ZABBIX_CATEGORY_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "all", label: "All Monitored Devices" },
  { id: "cctv", label: "CCTV Cameras" },
  { id: "printer", label: "Printers" },
  { id: "network", label: "Switches & Network" },
  { id: "nvr", label: "NVRs & Recording" },
  { id: "server", label: "Servers & VMs" },
  { id: "workstation", label: "PCs & Phones" },
  { id: "other", label: "Other Devices" },
];

const DIAGRAM_PALETTE = [
  "#06b6d4",
  "#10b981",
  "#3b82f6",
  "#8b5cf6",
  "#f59e0b",
  "#ec4899",
  "#14b8a6",
  "#f97316",
  "#ef4444",
  "#64748b",
];

interface TelemetrySample {
  time: string;
  healthPct: number;
  problems: number;
  avgRttMs: number;
  maxCpuPct: number;
}

function formatAge(sec: number): string {
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h`;
  return `${Math.floor(sec / 86400)}d`;
}

function severityClasses(sev: number): string {
  if (sev >= 5) return "border-rose-500 bg-rose-600/25 text-rose-100";
  if (sev === 4) return "border-orange-500 bg-orange-600/20 text-orange-100";
  if (sev === 3) return "border-amber-500 bg-amber-500/20 text-amber-100";
  if (sev === 2) return "border-yellow-500/60 bg-yellow-500/15 text-yellow-100";
  return "border-sky-500/50 bg-sky-500/15 text-sky-100";
}

function colSpanClass(span: number): string {
  if (span >= 12) return "col-span-12";
  if (span >= 8) return "col-span-12 lg:col-span-8";
  if (span >= 6) return "col-span-12 lg:col-span-6";
  if (span >= 4) return "col-span-12 sm:col-span-6 lg:col-span-4";
  return "col-span-12 sm:col-span-6 lg:col-span-3";
}

export function TvMonitoringStudioPage({ user, onLogout }: TvMonitoringStudioPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const isKiosk = user?.role === "tv_kiosk" || searchParams.get("kiosk") === "1";
  const canEdit = !isKiosk && hasPermission(user, "tv_studio_edit");

  const [boards, setBoards] = useState<MonitoringBoard[]>([]);
  const [floorplans, setFloorplans] = useState<Array<{ id: number; name: string }>>([]);
  const [activeBoardId, setActiveBoardId] = useState<number | null>(() => {
    const q = searchParams.get("board");
    return q && /^\d+$/.test(q) ? Number(q) : null;
  });

  const [live, setLive] = useState<LiveBoardPayload | null>(null);
  const [draft, setDraft] = useState<MonitoringBoard | null>(null);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nowClock, setNowClock] = useState(() => new Date());
  const [countdown, setCountdown] = useState(30);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [zTest, setZTest] = useState<ZabbixTestResult | null>(null);
  const [telemetryHistory, setTelemetryHistory] = useState<TelemetrySample[]>([]);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3500);
  };

  // Live 1-second wallboard clock
  useEffect(() => {
    const t = window.setInterval(() => setNowClock(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const loadBoards = useCallback(async (preferId?: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getMonitoringBoards();
      setBoards(res.boards);
      setFloorplans(res.floorplans);
      const nextId =
        preferId ??
        (activeBoardId && res.boards.some((b) => b.id === activeBoardId)
          ? activeBoardId
          : res.boards[0]?.id ?? null);
      setActiveBoardId(nextId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load monitoring boards");
    } finally {
      setLoading(false);
    }
  }, [activeBoardId]);

  const loadLiveBoard = useCallback(async (bid: number, force = false) => {
    try {
      const data = await api.getLiveBoard(bid, force);
      setLive(data);
      setDraft((prev) => (prev && prev.id === bid && customizerOpen ? prev : data.board));
      setCountdown(data.board.refresh_seconds || 30);

      // Append live telemetry point for rolling trend sparkline charts (up to 30 ticks)
      const zHosts = data.zabbix?.hosts || [];
      const rtts = zHosts.map((h) => h.ping_ms).filter((v): v is number => v != null);
      const cpus = zHosts.map((h) => h.cpu_pct).filter((v): v is number => v != null);
      // Fallback RTT from any Pacer ping watch widget if Zabbix doesn't report ICMP RTT
      let avgRtt = rtts.length ? rtts.reduce((a, b) => a + b, 0) / rtts.length : 0;
      if (rtts.length === 0 && data.widget_data) {
        const pingVals: number[] = [];
        for (const val of Object.values(data.widget_data)) {
          const maybe = val as { summary?: { overall_avg_rtt_ms?: number | null } };
          if (maybe?.summary?.overall_avg_rtt_ms != null) {
            pingVals.push(maybe.summary.overall_avg_rtt_ms);
          }
        }
        if (pingVals.length) {
          avgRtt = pingVals.reduce((a, b) => a + b, 0) / pingVals.length;
        }
      }
      const sample: TelemetrySample = {
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        healthPct: data.zabbix?.connected ? Number(data.zabbix.summary.health_pct || 0) : 100,
        problems: data.zabbix?.connected ? Number(data.zabbix.summary.active_problems || 0) : 0,
        avgRttMs: Math.round(avgRtt * 10) / 10,
        maxCpuPct: cpus.length ? Math.round(Math.max(...cpus) * 10) / 10 : 0,
      };
      setTelemetryHistory((prev) => [...prev.slice(-29), sample]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to refresh live board telemetry");
    }
  }, [customizerOpen]);

  useEffect(() => {
    loadBoards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeBoardId == null) {
      setLive(null);
      setDraft(null);
      return;
    }
    loadLiveBoard(activeBoardId, false);
  }, [activeBoardId, loadLiveBoard]);

  // Auto-refresh interval driven by the board's refresh_seconds
  useEffect(() => {
    if (activeBoardId == null) return;
    const sec = Math.max(10, draft?.refresh_seconds || live?.board.refresh_seconds || 30);
    setCountdown(sec);
    const tick = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          loadLiveBoard(activeBoardId, false);
          return sec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(tick);
  }, [activeBoardId, draft?.refresh_seconds, live?.board.refresh_seconds, loadLiveBoard]);

  const handleSeedLobby = async () => {
    try {
      const b = await api.seedLobbyBoard();
      flash(`Ready: "${b.name}"`);
      await loadBoards(b.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create lobby board");
    }
  };

  const handleCreateBlankBoard = async () => {
    try {
      const b = await api.createMonitoringBoard({
        name: `Custom TV Board #${boards.length + 1}`,
        description: "Custom NOC TV wallboard",
        resolution_preset: "4k_100in",
        width_px: 3840,
        height_px: 2160,
        ui_scale: 1.15,
        refresh_seconds: 30,
        theme: "noc_dark",
        header_title: "PACER NOC — CUSTOM INFRASTRUCTURE MONITOR",
        show_clock: true,
        carousel_enabled: false,
        carousel_seconds: 20,
        widgets: [
          { id: `w-${Date.now()}`, type: "kpi_banner", title: "Live Health Banner", col_span: 12, config: {} },
          { id: `w-${Date.now() + 1}`, type: "zabbix_problems", title: "Active Zabbix Problems", col_span: 6, config: { min_severity: 1, limit: 12 } },
          { id: `w-${Date.now() + 2}`, type: "zabbix_host_matrix", title: "Zabbix Hosts Status", col_span: 6, config: { group: "", limit: 24, only_down: false } },
        ],
      });
      setCustomizerOpen(true);
      await loadBoards(b.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create board");
    }
  };

  const handleSaveBoard = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await api.updateMonitoringBoard(draft.id, {
        name: draft.name,
        description: draft.description,
        resolution_preset: draft.resolution_preset,
        width_px: draft.width_px,
        height_px: draft.height_px,
        ui_scale: draft.ui_scale,
        refresh_seconds: draft.refresh_seconds,
        theme: draft.theme,
        header_title: draft.header_title,
        show_clock: draft.show_clock,
        carousel_enabled: draft.carousel_enabled,
        carousel_seconds: draft.carousel_seconds,
        widgets: draft.widgets,
      });
      setDraft(saved);
      flash("Board configuration saved to PostgreSQL!");
      await loadBoards(saved.id);
      await loadLiveBoard(saved.id, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBoard = async (bid: number) => {
    if (!window.confirm("Delete this TV monitoring board?")) return;
    try {
      await api.deleteMonitoringBoard(bid);
      setCustomizerOpen(false);
      await loadBoards();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
  };

  const handleTestZabbix = async () => {
    try {
      const res = await api.testZabbix();
      setZTest(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Zabbix test failed");
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore fullscreen API denial
    }
  };

  const addWidget = (type: MonitoringWidget["type"]) => {
    if (!draft) return;
    const spec = WIDGET_TYPES.find((t) => t.type === type);
    const defaultCfg: Record<string, unknown> =
      type === "zabbix_problems"
        ? { min_severity: 2, limit: 20 }
        : type === "zabbix_incident_log"
          ? { min_severity: 1, limit: 25, show_resolved: true }
          : type === "zabbix_host_matrix"
            ? { category: "all", group: "", limit: 250, only_down: false, density: "compact" }
            : type === "zabbix_top_metrics"
              ? { metric: "cpu_pct", limit: 8 }
              : type === "zabbix_custom_metric"
                ? { search: "cpu", host_id: "", warn_threshold: 75, crit_threshold: 90, limit: 10 }
                : type === "pacer_ping_watch"
                  ? { roles: ["Core Switch", "Distribution Switch", "Router", "NVR"] }
                  : type === "floorplan_live"
                    ? { floorplan_id: floorplans[0]?.id ?? null }
                    : {};
    const next: MonitoringWidget = {
      id: `w-${Date.now()}`,
      type,
      title: spec?.label || type,
      col_span: spec?.defaultSpan || 6,
      config: defaultCfg,
    };
    setDraft({ ...draft, widgets: [...draft.widgets, next] });
  };

  const updateWidget = (id: string, patch: Partial<MonitoringWidget>) => {
    if (!draft) return;
    setDraft({
      ...draft,
      widgets: draft.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    });
  };

  const moveWidget = (idx: number, dir: -1 | 1) => {
    if (!draft) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= draft.widgets.length) return;
    const arr = [...draft.widgets];
    const [item] = arr.splice(idx, 1);
    arr.splice(nextIdx, 0, item);
    setDraft({ ...draft, widgets: arr });
  };

  const removeWidget = (id: string) => {
    if (!draft) return;
    setDraft({ ...draft, widgets: draft.widgets.filter((w) => w.id !== id) });
  };

  const activeBoard = draft || live?.board || null;
  const zabbix = live?.zabbix;
  const netbox = live?.netbox;

  const themeBg =
    activeBoard?.theme === "oled_black"
      ? "bg-black border-slate-800"
      : activeBoard?.theme === "high_contrast"
        ? "bg-[#020617] border-cyan-500/40"
        : "bg-[#060b16] border-slate-800/90";

  // Resolution / aspect frame preview styling (when not full-bleed kiosk/fit_screen)
  const canvasStyle = useMemo<CSSProperties>(() => {
    if (!activeBoard) return {};
    const scale = activeBoard.ui_scale || 1;
    const base: CSSProperties = {
      fontSize: `${Math.round(scale * 100)}%`,
    };
    if (!isKiosk && !isFullscreen && activeBoard.resolution_preset !== "fit_screen" && activeBoard.width_px > 0 && activeBoard.height_px > 0) {
      base.aspectRatio = `${activeBoard.width_px} / ${activeBoard.height_px}`;
    }
    return base;
  }, [activeBoard, isKiosk, isFullscreen]);

  const renderWidget = (w: MonitoringWidget) => {
    const cfg = w.config || {};

    if (w.type === "kpi_banner") {
      const zSum = zabbix?.summary;
      const healthVal = zabbix?.connected ? Number(zSum?.health_pct ?? 0) : 0;
      const healthColor = healthVal >= 95 ? "#10b981" : healthVal >= 80 ? "#f59e0b" : "#f43f5e";
      return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/20 p-3">
            <div>
              <div className="font-mono text-[0.68em] uppercase text-emerald-400">Zabbix Health</div>
              <div className="mt-1 font-mono text-[1.65em] font-bold leading-none text-emerald-300">
                {zabbix?.connected ? `${healthVal}%` : "—"}
              </div>
              <div className="mt-1 font-mono text-[0.66em] text-slate-400">
                {zSum?.hosts_up ?? 0} UP / {zSum?.total_hosts ?? 0}
              </div>
            </div>
            <RadialGauge
              value={healthVal}
              max={100}
              size={64}
              strokeWidth={7}
              color={zabbix?.connected ? healthColor : "#475569"}
              valueText={zabbix?.connected ? `${Math.round(healthVal)}%` : "—"}
            />
          </div>

          <div
            className={`rounded-lg border p-3.5 ${
              (zSum?.hosts_down ?? 0) > 0
                ? "border-rose-500/70 bg-rose-950/35 animate-pulse"
                : "border-slate-800 bg-noc-surface/80"
            }`}
          >
            <div className="font-mono text-[0.68em] uppercase text-rose-400">Hosts Down</div>
            <div className="mt-1 font-mono text-[2em] font-bold leading-none text-rose-300">
              {zSum?.hosts_down ?? 0}
            </div>
            <div className="mt-1 font-mono text-[0.7em] text-slate-400">Live Zabbix ICMP/Agent</div>
          </div>

          <div
            className={`rounded-lg border p-3.5 ${
              (zSum?.critical_problems ?? 0) > 0
                ? "border-orange-500/70 bg-orange-950/30"
                : "border-slate-800 bg-noc-surface/80"
            }`}
          >
            <div className="font-mono text-[0.68em] uppercase text-amber-400">Active Alerts</div>
            <div className="mt-1 font-mono text-[2em] font-bold leading-none text-amber-300">
              {zSum?.active_problems ?? 0}
            </div>
            <div className="mt-1 font-mono text-[0.7em] text-slate-400">
              {zSum?.critical_problems ?? 0} High / Disaster
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-noc-surface/80 p-3.5">
            <div className="font-mono text-[0.68em] uppercase text-cyan-400">NetBox Assets</div>
            <div className="mt-1 font-mono text-[2em] font-bold leading-none text-cyan-200">
              {netbox?.total_devices ?? 0}
            </div>
            <div className="mt-1 font-mono text-[0.7em] text-slate-400">Documented devices</div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-noc-surface/80 p-3.5">
            <div className="font-mono text-[0.68em] uppercase text-sky-400">Switches & Core</div>
            <div className="mt-1 font-mono text-[2em] font-bold leading-none text-sky-200">
              {netbox?.switches_and_routers ?? 0}
            </div>
            <div className="mt-1 font-mono text-[0.7em] text-slate-400">Managed + access</div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-noc-surface/80 p-3.5">
            <div className="font-mono text-[0.68em] uppercase text-teal-400">Physical Cables</div>
            <div className="mt-1 font-mono text-[2em] font-bold leading-none text-teal-200">
              {netbox?.total_cables ?? 0}
            </div>
            <div className="mt-1 font-mono text-[0.7em] text-slate-400">Traced links</div>
          </div>
        </div>
      );
    }

    if (w.type === "live_trend_charts") {
      const times = telemetryHistory.map((s) => s.time);
      const last = telemetryHistory[telemetryHistory.length - 1];
      return (
        <div className="grid gap-3 md:grid-cols-3">
          <SparklineAreaChart
            label="Infrastructure Health"
            values={telemetryHistory.map((s) => s.healthPct)}
            timestamps={times}
            color="#10b981"
            unit="%"
            minValue={0}
            maxValue={100}
            currentValue={last ? last.healthPct.toFixed(1) : "—"}
          />
          <SparklineAreaChart
            label="Average Ping Latency"
            values={telemetryHistory.map((s) => s.avgRttMs)}
            timestamps={times}
            color="#22d3ee"
            unit=" ms"
            minValue={0}
            currentValue={last ? last.avgRttMs.toFixed(1) : "—"}
          />
          <SparklineAreaChart
            label="Active Zabbix Alerts"
            values={telemetryHistory.map((s) => s.problems)}
            timestamps={times}
            color={last && last.problems > 0 ? "#f59e0b" : "#8b5cf6"}
            minValue={0}
            currentValue={last ? String(last.problems) : "0"}
          />
        </div>
      );
    }

    if (w.type === "severity_health_charts") {
      const zSum = zabbix?.summary;
      const sevMap = zSum?.severity_counts || {};
      const sevBars = [
        { label: "Info", value: Number(sevMap[1] || 0), color: "#38bdf8" },
        { label: "Warn", value: Number(sevMap[2] || 0), color: "#facc15" },
        { label: "Avg", value: Number(sevMap[3] || 0), color: "#fb923c" },
        { label: "High", value: Number(sevMap[4] || 0), color: "#f97316" },
        { label: "Disast", value: Number(sevMap[5] || 0), color: "#f43f5e" },
      ];
      return (
        <div className="space-y-4">
          <DonutBreakdownChart
            size={124}
            strokeWidth={16}
            centerValue={zabbix?.connected ? `${Math.round(zSum?.health_pct ?? 0)}%` : "—"}
            centerLabel="UP"
            slices={[
              { label: "Hosts UP", value: zSum?.hosts_up ?? 0, color: "#10b981" },
              { label: "Hosts DOWN", value: zSum?.hosts_down ?? 0, color: "#f43f5e" },
              { label: "Unknown", value: zSum?.hosts_unknown ?? 0, color: "#64748b" },
            ]}
          />
          <div className="border-t border-slate-800/80 pt-3">
            <div className="mb-1 font-mono text-[0.68em] uppercase tracking-wider text-slate-400">
              Problems by Severity
            </div>
            <VerticalColumnChart data={sevBars} height={96} />
          </div>
        </div>
      );
    }

    if (w.type === "zabbix_category_cards") {
      if (!zabbix?.connected) {
        return (
          <div className="rounded border border-amber-500/40 bg-amber-950/20 p-3 text-[0.8em] text-amber-200">
            Zabbix offline ({zabbix?.error || "waiting for Zabbix telemetry"})
          </div>
        );
      }
      const cats = zabbix.categories || [];
      if (cats.length === 0) {
        return <div className="text-[0.8em] text-slate-400">No Zabbix host categories detected yet.</div>;
      }
      return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {cats.map((c) => {
            const pct = c.total > 0 ? Math.round((c.up / c.total) * 100) : 0;
            const col = c.down > 0 ? (pct < 80 ? "#f43f5e" : "#f59e0b") : "#10b981";
            return (
              <div
                key={c.id}
                className={`flex items-center justify-between gap-2 rounded-lg border p-3 ${
                  c.down > 0
                    ? "border-rose-500/50 bg-rose-950/20"
                    : "border-slate-800 bg-noc-bg/75"
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-[0.68em] uppercase tracking-wider text-slate-400">
                    {c.label}
                  </div>
                  <div className="mt-1 font-mono text-[1.4em] font-bold leading-none text-slate-100">
                    {c.up}
                    <span className="text-[0.6em] font-normal text-slate-400">/{c.total}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5 font-mono text-[0.64em]">
                    {c.down > 0 ? (
                      <span className="rounded bg-rose-500/25 px-1 text-rose-300">{c.down} DOWN</span>
                    ) : (
                      <span className="text-emerald-400">ALL UP</span>
                    )}
                    {c.problems > 0 && (
                      <span className="rounded bg-amber-500/20 px-1 text-amber-300">{c.problems} alerts</span>
                    )}
                  </div>
                </div>
                <RadialGauge
                  value={pct}
                  max={100}
                  size={56}
                  strokeWidth={6}
                  color={col}
                  valueText={`${pct}%`}
                />
              </div>
            );
          })}
        </div>
      );
    }

    if (w.type === "zabbix_incident_log") {
      if (!zabbix?.connected) {
        return (
          <div className="rounded border border-amber-500/40 bg-amber-950/20 p-3 text-[0.8em] text-amber-200">
            Zabbix offline: {zabbix?.error}
          </div>
        );
      }
      const minSev = Number(cfg.min_severity ?? 1);
      const limit = Number(cfg.limit ?? 25);
      const showResolved = cfg.show_resolved !== false;
      const incidents = (zabbix.incidents || [])
        .filter((ev) => ev.severity >= minSev && (showResolved || ev.status === "problem"))
        .slice(0, limit);

      if (incidents.length === 0) {
        return (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/15 py-6 text-center text-[0.8em] text-emerald-300">
            No recent Zabbix incidents matching severity ≥ {minSev}.
          </div>
        );
      }
      return (
        <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
          {incidents.map((ev) => {
            const isRes = ev.status === "resolved";
            const ts = ev.clock ? new Date(ev.clock * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
            return (
              <div
                key={ev.eventid}
                className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-[0.76em] ${
                  isRes
                    ? "border-emerald-500/30 bg-emerald-950/15 text-slate-200"
                    : severityClasses(ev.severity)
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[0.72em] font-bold uppercase ${
                        isRes ? "bg-emerald-500/25 text-emerald-300" : "bg-black/45 text-white"
                      }`}
                    >
                      {isRes ? "RESOLVED" : ev.severity_label}
                    </span>
                    <span className="truncate font-bold">{ev.host_name}</span>
                    {ts && <span className="text-[0.8em] opacity-65">@ {ts}</span>}
                  </div>
                  <div className="mt-0.5 truncate opacity-90">{ev.name}</div>
                </div>
                <div className="shrink-0 text-right font-mono text-[0.74em] opacity-80">
                  <div>{isRes ? `dur ${formatAge(ev.duration_sec)}` : `${formatAge(ev.age_sec)} ago`}</div>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    if (w.type === "zabbix_problems") {
      const minSev = Number(cfg.min_severity ?? 1);
      const limit = Number(cfg.limit ?? 15);
      const list = (zabbix?.problems || []).filter((p) => p.severity >= minSev).slice(0, limit);
      if (!zabbix?.connected) {
        return (
          <div className="rounded border border-amber-500/40 bg-amber-950/20 p-3 text-[0.8em] text-amber-200">
            Zabbix unreachable: {zabbix?.error || "Check ZABBIX_URL & ZABBIX_API_TOKEN in .env"}
          </div>
        );
      }
      if (list.length === 0) {
        return (
          <div className="flex flex-col items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-950/15 py-8 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-400" />
            <div className="mt-2 font-mono text-[1.15em] font-bold text-emerald-300">
              ALL SYSTEMS OPERATIONAL
            </div>
            <div className="text-[0.75em] text-slate-400">Zero active Zabbix alerts at severity ≥ {minSev}</div>
          </div>
        );
      }
      return (
        <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
          {list.map((p) => (
            <div
              key={p.eventid}
              className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-[0.8em] ${severityClasses(
                p.severity
              )}`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-mono font-bold">
                  <span className="rounded bg-black/40 px-1.5 py-0.5 text-[0.75em] uppercase">
                    {p.severity_label}
                  </span>
                  <span className="truncate">{p.host_name}</span>
                </div>
                <div className="mt-0.5 truncate opacity-90">{p.name}</div>
              </div>
              <div className="shrink-0 font-mono text-[0.78em] font-semibold opacity-80">
                {formatAge(p.age_sec)}
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (w.type === "zabbix_host_matrix") {
      const cat = String(cfg.category || "all").trim().toLowerCase();
      const grp = String(cfg.group || "").trim().toLowerCase();
      const onlyDown = Boolean(cfg.only_down);
      const compact = String(cfg.density || "compact") === "compact";
      const limit = Number(cfg.limit ?? 250);
      const matchedHosts = (zabbix?.hosts || [])
        .filter((h) => {
          if (cat && cat !== "all" && (h.category || "other") !== cat) return false;
          if (grp && !h.groups.some((g) => g.toLowerCase().includes(grp))) return false;
          if (onlyDown && h.state !== "down") return false;
          return true;
        })
        .sort((a, b) => {
          const score = (x: typeof a) => (x.state === "down" ? 0 : (x.problem_count ?? 0) > 0 ? 1 : x.state === "up" ? 2 : 3);
          const diff = score(a) - score(b);
          return diff !== 0 ? diff : a.name.localeCompare(b.name);
        });
      const hosts = matchedHosts.slice(0, limit);
      const upCnt = matchedHosts.filter((h) => h.state === "up").length;
      const dnCnt = matchedHosts.filter((h) => h.state === "down").length;

      if (!zabbix?.connected) {
        return <div className="text-[0.8em] text-amber-300">Zabbix offline ({zabbix?.error})</div>;
      }
      if (hosts.length === 0) {
        return (
          <div className="rounded border border-slate-800 bg-noc-bg/60 p-4 text-center text-[0.78em] text-slate-400">
            No Zabbix hosts matched filter (category: {cat || "all"}{grp ? `, group: ${grp}` : ""}).
          </div>
        );
      }
      return (
        <div className="space-y-2.5">
          {/* Live Status Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7em]">
            <div className="flex items-center gap-3">
              <span className="text-emerald-400 font-bold">{upCnt} UP</span>
              <span className={dnCnt > 0 ? "text-rose-400 font-bold" : "text-slate-500"}>{dnCnt} DOWN</span>
              <span className="text-slate-400">Showing {hosts.length} of {matchedHosts.length}</span>
            </div>
            <div className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-emerald-400"
                style={{ width: `${matchedHosts.length ? Math.round((upCnt / matchedHosts.length) * 100) : 0}%` }}
              />
            </div>
          </div>

          <div
            className={
              compact
                ? "grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 max-h-[520px] overflow-y-auto pr-1"
                : "grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 max-h-[520px] overflow-y-auto pr-1"
            }
          >
            {hosts.map((h) => {
              const hasProb = (h.problem_count ?? 0) > 0;
              return (
                <div
                  key={h.hostid}
                  title={`${h.name} · ${h.ip || "no IP"} · ${h.groups.join(", ")}`}
                  className={`rounded-md border ${compact ? "px-2 py-1.5 text-[0.7em]" : "p-2.5 text-[0.76em]"} ${
                    h.state === "down"
                      ? "border-rose-500/80 bg-rose-950/40"
                      : hasProb
                        ? "border-amber-500/50 bg-amber-950/20"
                        : h.state === "up"
                          ? "border-emerald-500/35 bg-emerald-950/15"
                          : "border-slate-700 bg-slate-900/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-mono font-semibold text-slate-100">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          h.state === "down"
                            ? "bg-rose-400 animate-ping"
                            : hasProb
                              ? "bg-amber-400"
                              : h.state === "up"
                                ? "bg-emerald-400"
                                : "bg-slate-500"
                        }`}
                      />
                      <span className="truncate">{h.name}</span>
                    </div>
                    {hasProb && (
                      <span className="shrink-0 rounded bg-amber-500/25 px-1 text-[0.8em] text-amber-200">
                        {h.problem_count}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[0.82em] text-slate-400">
                    {h.ip || "—"}
                    {h.ping_ms != null ? ` · ${h.ping_ms}ms` : ""}
                  </div>
                  {!compact && (h.cpu_pct != null || h.mem_pct != null || h.uptime_sec != null) && (
                    <div className="mt-1 flex flex-wrap gap-2 font-mono text-[0.8em] text-cyan-300">
                      {h.cpu_pct != null && <span>CPU {h.cpu_pct}%</span>}
                      {h.mem_pct != null && <span>RAM {h.mem_pct}%</span>}
                      {h.uptime_sec != null && <span className="text-slate-400">Up {formatAge(h.uptime_sec)}</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (w.type === "zabbix_top_metrics") {
      const metric = String(cfg.metric || "cpu_pct") as "cpu_pct" | "mem_pct" | "ping_ms" | "net_in_mbps";
      const limit = Number(cfg.limit ?? 8);
      const unit = metric === "ping_ms" ? " ms" : metric === "net_in_mbps" ? " Mbps" : "%";
      const maxVal = metric === "ping_ms" ? 50 : metric === "net_in_mbps" ? 1000 : 100;
      const ranked = (zabbix?.hosts || [])
        .filter((h) => h[metric] != null)
        .sort((a, b) => Number(b[metric] || 0) - Number(a[metric] || 0))
        .slice(0, limit);

      if (ranked.length === 0) {
        return <div className="text-[0.8em] text-slate-500">No Zabbix {metric} telemetry reported yet.</div>;
      }
      const avgVal = Math.round((ranked.reduce((a, h) => a + Number(h[metric] || 0), 0) / ranked.length) * 10) / 10;
      return (
        <div className="grid gap-4 sm:grid-cols-12 items-center">
          <div className="sm:col-span-4 flex flex-col items-center justify-center rounded-lg border border-slate-800/80 bg-noc-bg/60 p-3">
            <RadialGauge
              value={avgVal}
              max={maxVal}
              size={108}
              strokeWidth={10}
              color={metric.endsWith("_pct") && avgVal >= 80 ? "#f43f5e" : "#22d3ee"}
              valueText={`${avgVal}${unit.trim()}`}
              label={`Top-${ranked.length} Avg`}
            />
          </div>
          <div className="sm:col-span-8">
            <HorizontalBarChart
              defaultMax={maxVal}
              data={ranked.map((h) => {
                const val = Number(h[metric] || 0);
                const barColor =
                  metric.endsWith("_pct") && val >= 85
                    ? "#f43f5e"
                    : metric.endsWith("_pct") && val >= 65
                      ? "#f59e0b"
                      : "#22d3ee";
                return { label: h.name, value: val, max: maxVal, unit, color: barColor };
              })}
            />
          </div>
        </div>
      );
    }

    if (w.type === "zabbix_custom_metric") {
      const wd = (live?.widget_data?.[w.id] || {}) as { items?: ZabbixItem[]; error?: string };
      const items = wd.items || [];
      const warnT = Number(cfg.warn_threshold ?? 75);
      const critT = Number(cfg.crit_threshold ?? 90);
      if (wd.error) return <div className="text-[0.8em] text-rose-300">{wd.error}</div>;
      if (items.length === 0) {
        return (
          <div className="text-[0.8em] text-slate-400">
            No matching Zabbix items for search &quot;{String(cfg.search || "")}&quot;. Edit widget to set a Zabbix item keyword.
          </div>
        );
      }
      return (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {items.map((it) => {
            const num = Number(it.lastvalue);
            const isNum = !Number.isNaN(num);
            const isCrit = isNum && critT > 0 && num >= critT;
            const isWarn = isNum && warnT > 0 && num >= warnT && !isCrit;
            const col = isCrit ? "#f43f5e" : isWarn ? "#f59e0b" : "#22d3ee";
            const gaugeMax = it.units === "%" ? 100 : Math.max(critT || 100, num || 1);
            return (
              <div
                key={it.itemid}
                className={`flex items-center justify-between gap-2 rounded-md border p-2.5 text-[0.78em] ${
                  isCrit
                    ? "border-rose-500/70 bg-rose-950/30"
                    : isWarn
                      ? "border-amber-500/60 bg-amber-950/25"
                      : "border-slate-800 bg-noc-bg/80"
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-[0.85em] text-cyan-300">{it.host_name}</div>
                  <div className="truncate text-slate-300">{it.name}</div>
                  <div className="mt-1 font-mono text-[1.25em] font-bold text-slate-100">
                    {it.lastvalue} {it.units}
                  </div>
                </div>
                {isNum && (
                  <RadialGauge
                    value={num}
                    max={gaugeMax}
                    size={54}
                    strokeWidth={6}
                    color={col}
                    valueText={num >= 1000 ? `${(num / 1000).toFixed(1)}k` : String(Math.round(num))}
                  />
                )}
              </div>
            );
          })}
        </div>
      );
    }

    if (w.type === "pacer_ping_watch") {
      const pr = live?.widget_data?.[w.id] as BulkPingResponse | undefined;
      const rows = pr?.results || [];
      const online = rows.filter((r) => r.state === "online").length;
      const reachPct = rows.length ? Math.round((online / rows.length) * 100) : 0;
      const rttBars = rows
        .filter((r) => r.avg_rtt_ms != null)
        .sort((a, b) => (b.avg_rtt_ms ?? 0) - (a.avg_rtt_ms ?? 0))
        .slice(0, 8)
        .map((r) => ({
          label: r.name,
          value: Math.round((r.avg_rtt_ms ?? 0) * 10) / 10,
          color: (r.avg_rtt_ms ?? 0) > 20 ? "#f59e0b" : "#10b981",
        }));
      return (
        <div className="space-y-3">
          {rows.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-12 items-center rounded-lg border border-slate-800/80 bg-noc-bg/60 p-3">
              <div className="sm:col-span-4 flex justify-center">
                <RadialGauge
                  value={reachPct}
                  max={100}
                  size={88}
                  strokeWidth={9}
                  color={reachPct === 100 ? "#10b981" : reachPct >= 80 ? "#f59e0b" : "#f43f5e"}
                  sublabel={`${online}/${rows.length} UP`}
                />
              </div>
              <div className="sm:col-span-8">
                {rttBars.length > 0 ? (
                  <VerticalColumnChart data={rttBars} height={84} unit="ms" />
                ) : (
                  <div className="text-center font-mono text-[0.75em] text-slate-500">
                    Waiting for ICMP RTT telemetry...
                  </div>
                )}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {rows.map((r) => (
              <div
                key={r.device_id}
                className={`rounded-md border p-2 text-[0.76em] ${
                  r.state === "online"
                    ? "border-emerald-500/40 bg-emerald-950/15"
                    : "border-rose-500/70 bg-rose-950/35"
                }`}
              >
                <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-100">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      r.state === "online" ? "bg-emerald-400" : "bg-rose-400"
                    }`}
                  />
                  <span className="truncate">{r.name}</span>
                </div>
                <div className="mt-0.5 font-mono text-[0.82em] text-slate-400">
                  {r.ip} · {r.avg_rtt_ms != null ? `${r.avg_rtt_ms}ms` : "DOWN"}
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (w.type === "floorplan_live") {
      const wd = (live?.widget_data?.[w.id] || {}) as {
        floorplan?: FloorPlanDetail;
        pings?: Record<number, { state: string }>;
        error?: string;
      };
      const fp = wd.floorplan;
      if (!fp) {
        return <div className="text-[0.8em] text-slate-400">{wd.error || "Select a Floor Plan in widget settings."}</div>;
      }
      const pinMap = new Map(fp.pins.map((p) => [p.device_id, p]));
      return (
        <div
          className="relative w-full overflow-hidden rounded-lg border border-slate-800 bg-[#050914]"
          style={{ aspectRatio: "16 / 9" }}
        >
          {fp.image_data && (
            <img src={fp.image_data} alt={fp.name} className="absolute inset-0 h-full w-full object-contain opacity-85" />
          )}
          {fp.zones.map((z) => (
            <div
              key={z.id}
              style={{
                left: `${z.x_pct}%`,
                top: `${z.y_pct}%`,
                width: `${z.w_pct}%`,
                height: `${z.h_pct}%`,
                borderColor: z.color,
                backgroundColor: `${z.color}15`,
              }}
              className="absolute rounded border"
            >
              <span
                style={{ backgroundColor: z.color }}
                className="px-1 font-mono text-[0.58em] font-bold text-slate-950"
              >
                {z.area_code} {z.label}
              </span>
            </div>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            {fp.edges.map((e) => {
              const a = pinMap.get(e.from_device_id);
              const b = pinMap.get(e.to_device_id);
              if (!a || !b) return null;
              return <line key={e.cable_id} x1={a.x_pct} y1={a.y_pct} x2={b.x_pct} y2={b.y_pct} stroke={e.color} strokeWidth={0.4} strokeOpacity={0.8} />;
            })}
          </svg>
          {fp.pins.map((p) => {
            const st = wd.pings?.[p.device_id]?.state;
            const dot = st === "online" ? "#10b981" : st === "offline" ? "#f43f5e" : "#22d3ee";
            return (
              <div
                key={p.device_id}
                style={{ left: `${p.x_pct}%`, top: `${p.y_pct}%`, transform: "translate(-50%,-50%)" }}
                className="absolute flex flex-col items-center"
              >
                <span className="h-3 w-3 rounded-full border border-white/80" style={{ backgroundColor: dot }} />
                <span className="rounded bg-black/80 px-1 font-mono text-[0.52em] text-slate-100">{p.name}</span>
              </div>
            );
          })}
        </div>
      );
    }

    // site_breakdown (Campus Donut + Role Horizontal Bar Chart)
    const siteSlices = (netbox?.by_site || []).map((s, idx) => ({
      label: s.label,
      value: s.count,
      color: DIAGRAM_PALETTE[idx % DIAGRAM_PALETTE.length],
    }));
    const roleBars = (netbox?.by_role || []).slice(0, 8).map((r, idx) => ({
      label: r.label,
      value: r.count,
      color: DIAGRAM_PALETTE[idx % DIAGRAM_PALETTE.length],
    }));
    return (
      <div className="grid gap-6 lg:grid-cols-12 items-center">
        <div className="lg:col-span-5">
          <div className="mb-2 font-mono text-[0.72em] uppercase tracking-wider text-slate-400">
            Campus Site Distribution
          </div>
          <DonutBreakdownChart
            slices={siteSlices}
            centerValue={netbox?.total_devices ?? 0}
            centerLabel="Assets"
            size={148}
            strokeWidth={20}
          />
        </div>
        <div className="lg:col-span-7">
          <div className="mb-2 font-mono text-[0.72em] uppercase tracking-wider text-slate-400">
            Assets by Device Role
          </div>
          <HorizontalBarChart data={roleBars} />
        </div>
      </div>
    );
  };

  return (
    <div className={isKiosk ? "min-h-screen p-3 sm:p-5" : "space-y-4"}>
      {/* Studio Control Bar (Hidden in Locked Kiosk & Fullscreen TV Mode) */}
      {!isKiosk && !isFullscreen && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Tv className="h-5 w-5 text-cyan-400" />
                <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-100">
                  TV Monitoring Studio · 100&quot; Samsung Lobby Wallboard
                </h1>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Live Zabbix + NetBox + Pacer telemetry · Customize resolution, font scale & widgets,
                then lock a Kiosk user to this board for always-on lobby display.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={handleTestZabbix}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-noc-surface px-3 py-1.5 text-slate-200 hover:border-cyan-500/40"
                  >
                    <Plug className="h-3.5 w-3.5 text-emerald-400" />
                    Test Zabbix
                  </button>
                  <button
                    type="button"
                    onClick={handleSeedLobby}
                    className="inline-flex items-center gap-1.5 rounded-md border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 font-medium text-violet-200 hover:bg-violet-500/25"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    100&quot; Lobby Preset
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateBlankBoard}
                    className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 font-medium text-cyan-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Board
                  </button>
                </>
              )}
              {activeBoard && (
                <>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setCustomizerOpen((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-medium ${
                        customizerOpen
                          ? "border-amber-500/60 bg-amber-500/20 text-amber-200"
                          : "border-slate-700 bg-noc-surface text-slate-200"
                      }`}
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Customize TV
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-200 hover:bg-emerald-500/30"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    Present Fullscreen
                  </button>
                </>
              )}
            </div>
          </div>

          {zTest && (
            <div
              className={`noc-card p-3 text-xs ${
                zTest.reachable
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-200"
              }`}
            >
              {zTest.reachable
                ? `Zabbix v${zTest.version} connected at ${zTest.url} (${zTest.latency_ms}ms) · ${zTest.host_count} hosts · ${zTest.problem_count} active problems`
                : `Zabbix connection error: ${zTest.error}`}
            </div>
          )}

          {error && (
            <div className="noc-card border-rose-500/40 p-3 text-xs text-rose-200">{error}</div>
          )}
          {notice && (
            <div className="noc-card border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              {notice}
            </div>
          )}

          {boards.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {boards.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setActiveBoardId(b.id);
                    setSearchParams({ board: String(b.id) });
                  }}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                    activeBoardId === b.id
                      ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-200"
                      : "border-slate-800 bg-noc-surface text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {b.name}
                  <span className="ml-2 font-mono text-[10px] text-slate-500">
                    {b.resolution_preset === "fit_screen" ? "Auto" : `${b.width_px}×${b.height_px}`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Studio Customizer Drawer (Resolution, Scale, Theme & Widgets Builder) */}
      {canEdit && customizerOpen && draft && !isFullscreen && (
        <div className="noc-card border-amber-500/40 p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <span className="font-semibold uppercase tracking-wider text-amber-300">
              TV Board Customizer · Board #{draft.id}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDeleteBoard(draft.id)}
                className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-rose-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveBoard}
                className="inline-flex items-center gap-1.5 rounded border border-emerald-500/50 bg-emerald-500/20 px-3.5 py-1 font-semibold text-emerald-200"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving..." : "Save Board"}
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-slate-400">Board Name</label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="noc-input mt-1 w-full text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-slate-400">TV Wallboard Header Title</label>
              <input
                type="text"
                value={draft.header_title}
                onChange={(e) => setDraft({ ...draft, header_title: e.target.value })}
                className="noc-input mt-1 w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-slate-400">Theme</label>
              <select
                value={draft.theme}
                onChange={(e) => setDraft({ ...draft, theme: e.target.value })}
                className="noc-input mt-1 w-full text-xs"
              >
                <option value="noc_dark">Pacer NOC Dark</option>
                <option value="oled_black">Pure OLED Black (Anti-Glare TV)</option>
                <option value="high_contrast">High Contrast Lobby</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <label className="block text-slate-400">TV Resolution / Size Preset</label>
              <select
                value={draft.resolution_preset}
                onChange={(e) => {
                  const p = RESOLUTION_PRESETS.find((x) => x.id === e.target.value);
                  setDraft({
                    ...draft,
                    resolution_preset: e.target.value,
                    width_px: p && p.w > 0 ? p.w : draft.width_px,
                    height_px: p && p.h > 0 ? p.h : draft.height_px,
                  });
                }}
                className="noc-input mt-1 w-full text-xs"
              >
                {RESOLUTION_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-400">Width × Height (px)</label>
              <div className="mt-1 flex items-center gap-1">
                <input
                  type="number"
                  value={draft.width_px}
                  onChange={(e) =>
                    setDraft({ ...draft, resolution_preset: "custom", width_px: Number(e.target.value) })
                  }
                  className="noc-input w-full py-1.5 font-mono text-xs"
                />
                <span>×</span>
                <input
                  type="number"
                  value={draft.height_px}
                  onChange={(e) =>
                    setDraft({ ...draft, resolution_preset: "custom", height_px: Number(e.target.value) })
                  }
                  className="noc-input w-full py-1.5 font-mono text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-400">
                TV Font Scale ({Math.round(draft.ui_scale * 100)}%)
              </label>
              <input
                type="range"
                min={0.75}
                max={1.8}
                step={0.05}
                value={draft.ui_scale}
                onChange={(e) => setDraft({ ...draft, ui_scale: Number(e.target.value) })}
                className="mt-2.5 w-full accent-cyan-400"
              />
            </div>
            <div>
              <label className="block text-slate-400">Auto-Refresh (sec)</label>
              <select
                value={draft.refresh_seconds}
                onChange={(e) => setDraft({ ...draft, refresh_seconds: Number(e.target.value) })}
                className="noc-input mt-1 w-full font-mono text-xs"
              >
                <option value={15}>15s (Fast)</option>
                <option value={30}>30s (Recommended)</option>
                <option value={60}>60s</option>
                <option value={120}>120s</option>
              </select>
            </div>
          </div>

          {/* Add Widget Bar */}
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="font-semibold text-slate-300">Add Live Monitoring Widget:</div>
            <div className="flex flex-wrap gap-1.5">
              {WIDGET_TYPES.map((wt) => (
                <button
                  key={wt.type}
                  type="button"
                  onClick={() => addWidget(wt.type)}
                  className="inline-flex items-center gap-1 rounded border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] text-cyan-200 hover:bg-cyan-500/20"
                >
                  <Plus className="h-3 w-3" />
                  {wt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Widget List Editor */}
          <datalist id="zabbix-groups-datalist">
            {(zabbix?.groups || []).map((g) => (
              <option key={g.groupid} value={g.name} />
            ))}
          </datalist>
          <div className="space-y-2">
            {draft.widgets.map((w, idx) => (
              <div
                key={w.id}
                className="flex flex-wrap items-center gap-2 rounded-md border border-slate-800 bg-noc-bg/80 p-2.5"
              >
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                  {w.type}
                </span>
                <input
                  type="text"
                  value={w.title}
                  onChange={(e) => updateWidget(w.id, { title: e.target.value })}
                  className="noc-input flex-1 min-w-[160px] py-1 text-xs"
                />
                <select
                  value={w.col_span}
                  onChange={(e) => updateWidget(w.id, { col_span: Number(e.target.value) })}
                  className="noc-input py-1 font-mono text-xs"
                >
                  <option value={12}>Full Width (12/12)</option>
                  <option value={8}>Wide (8/12)</option>
                  <option value={6}>Half (6/12)</option>
                  <option value={4}>Third (4/12)</option>
                </select>

                {/* Widget-specific full customizer controls */}
                {w.type === "zabbix_host_matrix" && (
                  <>
                    <select
                      value={String(w.config.category || "all")}
                      onChange={(e) =>
                        updateWidget(w.id, { config: { ...w.config, category: e.target.value } })
                      }
                      className="noc-input py-1 text-xs"
                    >
                      {ZABBIX_CATEGORY_OPTIONS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      list="zabbix-groups-datalist"
                      value={String(w.config.group || "")}
                      onChange={(e) =>
                        updateWidget(w.id, { config: { ...w.config, group: e.target.value } })
                      }
                      placeholder="Zabbix Group (blank=all)"
                      className="noc-input w-40 py-1 text-xs"
                    />
                    <select
                      value={String(w.config.density || "compact")}
                      onChange={(e) =>
                        updateWidget(w.id, { config: { ...w.config, density: e.target.value } })
                      }
                      className="noc-input py-1 text-xs"
                    >
                      <option value="compact">Compact TV Grid</option>
                      <option value="standard">Detailed Cards</option>
                    </select>
                    <select
                      value={Number(w.config.limit ?? 250)}
                      onChange={(e) =>
                        updateWidget(w.id, { config: { ...w.config, limit: Number(e.target.value) } })
                      }
                      className="noc-input py-1 font-mono text-xs"
                    >
                      <option value={24}>Max 24</option>
                      <option value={60}>Max 60</option>
                      <option value={150}>Max 150</option>
                      <option value={300}>All (300)</option>
                    </select>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={Boolean(w.config.only_down)}
                        onChange={(e) =>
                          updateWidget(w.id, { config: { ...w.config, only_down: e.target.checked } })
                        }
                      />
                      Down Only
                    </label>
                  </>
                )}
                {(w.type === "zabbix_problems" || w.type === "zabbix_incident_log") && (
                  <>
                    <select
                      value={Number(w.config.min_severity ?? 1)}
                      onChange={(e) =>
                        updateWidget(w.id, { config: { ...w.config, min_severity: Number(e.target.value) } })
                      }
                      className="noc-input py-1 text-xs"
                    >
                      <option value={0}>All Severities</option>
                      <option value={1}>≥ Info</option>
                      <option value={2}>≥ Warning</option>
                      <option value={3}>≥ Average</option>
                      <option value={4}>≥ High</option>
                      <option value={5}>Disaster Only</option>
                    </select>
                    <select
                      value={Number(w.config.limit ?? 20)}
                      onChange={(e) =>
                        updateWidget(w.id, { config: { ...w.config, limit: Number(e.target.value) } })
                      }
                      className="noc-input py-1 font-mono text-xs"
                    >
                      <option value={12}>12 rows</option>
                      <option value={25}>25 rows</option>
                      <option value={50}>50 rows</option>
                    </select>
                    {w.type === "zabbix_incident_log" && (
                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={w.config.show_resolved !== false}
                          onChange={(e) =>
                            updateWidget(w.id, { config: { ...w.config, show_resolved: e.target.checked } })
                          }
                        />
                        Include Resolved
                      </label>
                    )}
                  </>
                )}
                {w.type === "zabbix_top_metrics" && (
                  <select
                    value={String(w.config.metric || "cpu_pct")}
                    onChange={(e) =>
                      updateWidget(w.id, { config: { ...w.config, metric: e.target.value } })
                    }
                    className="noc-input py-1 text-xs"
                  >
                    <option value="cpu_pct">CPU Utilization %</option>
                    <option value="mem_pct">Memory Utilization %</option>
                    <option value="ping_ms">Ping Latency (ms)</option>
                    <option value="net_in_mbps">Network In (Mbps)</option>
                  </select>
                )}
                {w.type === "zabbix_custom_metric" && (
                  <>
                    <input
                      type="text"
                      value={String(w.config.search || "")}
                      onChange={(e) =>
                        updateWidget(w.id, { config: { ...w.config, search: e.target.value } })
                      }
                      placeholder="Item keyword (temp, disk, toner...)"
                      className="noc-input w-44 py-1 font-mono text-xs"
                    />
                    <input
                      type="number"
                      value={Number(w.config.warn_threshold ?? 75)}
                      onChange={(e) =>
                        updateWidget(w.id, { config: { ...w.config, warn_threshold: Number(e.target.value) } })
                      }
                      title="Warning Threshold"
                      placeholder="Warn"
                      className="noc-input w-16 py-1 font-mono text-xs"
                    />
                    <input
                      type="number"
                      value={Number(w.config.crit_threshold ?? 90)}
                      onChange={(e) =>
                        updateWidget(w.id, { config: { ...w.config, crit_threshold: Number(e.target.value) } })
                      }
                      title="Critical Threshold"
                      placeholder="Crit"
                      className="noc-input w-16 py-1 font-mono text-xs"
                    />
                  </>
                )}
                {w.type === "pacer_ping_watch" && (
                  <input
                    type="text"
                    value={Array.isArray(w.config.roles) ? (w.config.roles as string[]).join(", ") : ""}
                    onChange={(e) =>
                      updateWidget(w.id, {
                        config: {
                          ...w.config,
                          roles: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        },
                      })
                    }
                    placeholder="Roles CSV (Core Switch, NVR, CCTV...)"
                    className="noc-input w-56 py-1 text-xs"
                  />
                )}
                {w.type === "floorplan_live" && (
                  <select
                    value={String(w.config.floorplan_id || "")}
                    onChange={(e) =>
                      updateWidget(w.id, {
                        config: { ...w.config, floorplan_id: e.target.value ? Number(e.target.value) : null },
                      })
                    }
                    className="noc-input py-1 text-xs"
                  >
                    <option value="">Choose Floor Plan...</option>
                    {floorplans.map((fp) => (
                      <option key={fp.id} value={String(fp.id)}>
                        {fp.name}
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveWidget(idx, -1)}
                    className="rounded border border-slate-700 p-1 text-slate-300 hover:border-cyan-500"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveWidget(idx, 1)}
                    className="rounded border border-slate-700 p-1 text-slate-300 hover:border-cyan-500"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeWidget(w.id)}
                    className="rounded border border-rose-500/40 p-1 text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live TV Wallboard Presentation Frame */}
      {loading && !activeBoard ? (
        <div className="noc-card p-10 text-center text-xs text-slate-400">
          Loading TV Monitoring Studio...
        </div>
      ) : !activeBoard ? (
        <div className="noc-card p-10 text-center space-y-3">
          <Tv className="mx-auto h-10 w-10 text-slate-600" />
          <div className="text-sm font-medium text-slate-200">No TV Monitoring Board configured yet</div>
          {canEdit && (
            <button
              type="button"
              onClick={handleSeedLobby}
              className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/50 bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-200"
            >
              <Sparkles className="h-4 w-4" />
              Create Lobby 4K TV Wallboard Preset
            </button>
          )}
        </div>
      ) : (
        <div
          style={canvasStyle}
          className={`rounded-xl border p-4 sm:p-5 shadow-2xl space-y-4 ${themeBg}`}
        >
          {/* TV Wallboard Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 pb-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-400">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <div className="font-mono text-[1.15em] font-bold tracking-wide text-slate-100">
                  {activeBoard.header_title}
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[0.72em] text-slate-400">
                  <span>
                    Zabbix:{" "}
                    <strong className={zabbix?.connected ? "text-emerald-400" : "text-rose-400"}>
                      {zabbix?.connected ? "LIVE CONNECTED" : "OFFLINE"}
                    </strong>
                  </span>
                  <span>Next refresh: {countdown}s</span>
                  <span>Pacer NOC</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {activeBoard.show_clock && (
                <div className="text-right font-mono">
                  <div className="text-[1.45em] font-bold leading-none text-cyan-300">
                    {nowClock.toLocaleTimeString()}
                  </div>
                  <div className="mt-0.5 text-[0.7em] text-slate-400">
                    {nowClock.toLocaleDateString()}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => activeBoardId && loadLiveBoard(activeBoardId, true)}
                title="Refresh now"
                className="rounded-md border border-slate-800 bg-noc-surface/80 p-2 text-slate-400 hover:text-cyan-300"
              >
                <RefreshCw className="h-4 w-4" />
              </button>

              {(isFullscreen || isKiosk) && (
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title="Toggle Fullscreen"
                  className="rounded-md border border-slate-800 bg-noc-surface/80 p-2 text-slate-400 hover:text-cyan-300"
                >
                  {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
              )}

              {isKiosk && onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out TV Kiosk"
                  className="rounded-md border border-slate-800 bg-noc-surface/80 p-2 text-slate-500 opacity-40 hover:opacity-100 hover:text-rose-300"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Live Widget Grid */}
          <div className="grid grid-cols-12 gap-4">
            {activeBoard.widgets.map((w) => (
              <div
                key={w.id}
                className={`rounded-xl border border-slate-800/90 bg-noc-surface/75 p-4 ${colSpanClass(
                  w.col_span
                )}`}
              >
                <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-2">
                  <h2 className="font-mono text-[0.82em] font-semibold uppercase tracking-wider text-slate-300">
                    {w.title}
                  </h2>
                  {w.type === "zabbix_problems" && (zabbix?.summary.critical_problems ?? 0) > 0 && (
                    <AlertTriangle className="h-4 w-4 text-rose-400 animate-pulse" />
                  )}
                </div>
                {renderWidget(w)}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
