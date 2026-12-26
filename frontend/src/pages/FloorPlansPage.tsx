import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  Cable,
  Edit3,
  Eye,
  GitBranch,
  ImageOff,
  Layers,
  Map,
  MapPin,
  Maximize2,
  Minimize2,
  Plus,
  QrCode,
  Search,
  Settings,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api } from "../api/client";
import type {
  BulkPingItem,
  DeviceSummary,
  FloorPlanDetail,
  FloorPlanLocationRef,
  FloorPlanPin,
  FloorPlanSummary,
  FloorPlanZone,
} from "../types";
import { NetworkToolsModal, type ToolMode } from "../components/NetworkToolsModal";
import { StatusPill } from "../components/StatusPill";

const ZONE_COLORS = ["#06b6d4", "#10b981", "#3b82f6", "#8b5cf6", "#f59e0b", "#ef4444", "#ec4899", "#64748b"];

export function FloorPlansPage() {
  const [plans, setPlans] = useState<FloorPlanSummary[]>([]);
  const [sites, setSites] = useState<Array<{ id: number; name: string }>>([]);
  const [locations, setLocations] = useState<FloorPlanLocationRef[]>([]);
  const [allDevices, setAllDevices] = useState<DeviceSummary[]>([]);

  const [activeId, setActiveId] = useState<number | null>(null);
  const [detail, setDetail] = useState<FloorPlanDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Canvas view & edit toggles
  const [editMode, setEditMode] = useState(false);
  const [showCables, setShowCables] = useState(true);
  const [showZones, setShowZones] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [zoomPct, setZoomPct] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [editPlanModalOpen, setEditPlanModalOpen] = useState(false);
  const [editPlanName, setEditPlanName] = useState("");
  const [editPlanSiteId, setEditPlanSiteId] = useState("");
  const [editPlanBuilding, setEditPlanBuilding] = useState("");
  const [editPlanFloorLabel, setEditPlanFloorLabel] = useState("");
  const [editPlanDesc, setEditPlanDesc] = useState("");
  const mapPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await (mapPanelRef.current || document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore fullscreen denial
    }
  };

  // Interaction state
  const [selectedPinId, setSelectedPinId] = useState<number | null>(null);
  const [placingDevice, setPlacingDevice] = useState<DeviceSummary | null>(null);
  const [draggingDeviceId, setDraggingDeviceId] = useState<number | null>(null);
  const [dragCoords, setDragCoords] = useState<{ x: number; y: number } | null>(null);
  const [deviceQuery, setDeviceQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");

  // Draw-a-zone (drag rectangle) + move-a-zone (drag box) state
  const [drawMode, setDrawMode] = useState(false);
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [drawRect, setDrawRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [zoneDrag, setZoneDrag] = useState<{
    id: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const [zoneDragPos, setZoneDragPos] = useState<{ x: number; y: number } | null>(null);

  // Live ping overlay state
  const [pinging, setPinging] = useState(false);
  const [pingByDevId, setPingByDevId] = useState<Record<number, BulkPingItem>>({});
  const [toolModal, setToolModal] = useState<{ open: boolean; mode: ToolMode; ip: string; name: string }>({
    open: false,
    mode: "ping",
    ip: "",
    name: "",
  });

  // Modals (Create FloorPlan & Add/Edit Zone)
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSiteId, setNewSiteId] = useState("");
  const [newBuilding, setNewBuilding] = useState("Main Office Building");
  const [newFloorLabel, setNewFloorLabel] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newImageData, setNewImageData] = useState("");

  const [zoneModalOpen, setZoneModalOpen] = useState(false);
  const [editingZoneId, setEditingZoneId] = useState<number | null>(null);
  const [zLocationId, setZLocationId] = useState("");
  const [zLabel, setZLabel] = useState("");
  const [zAreaCode, setZAreaCode] = useState("");
  const [zX, setZX] = useState(10);
  const [zY, setZY] = useState(10);
  const [zW, setZW] = useState(22);
  const [zH, setZH] = useState(22);
  const [zColor, setZColor] = useState("#06b6d4");

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const imageUploadRef = useRef<HTMLInputElement | null>(null);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), Math.min(12000, 3500 + msg.length * 25));
  };

  const loadList = async (selectId?: number) => {
    setLoading(true);
    setError(null);
    try {
      const [fpRes, devRes] = await Promise.all([api.getFloorPlans(), api.getDevices()]);
      setPlans(fpRes.floorplans);
      setSites(fpRes.sites);
      setLocations(fpRes.locations);
      setAllDevices(devRes);
      const nextId =
        selectId ??
        (activeId && fpRes.floorplans.some((p) => p.id === activeId)
          ? activeId
          : fpRes.floorplans[0]?.id ?? null);
      setActiveId(nextId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load floor plans");
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (fpId: number) => {
    setError(null);
    try {
      const res = await api.getFloorPlanDetail(fpId);
      setDetail(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load floor plan details");
    }
  };

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeId != null) {
      setSelectedPinId(null);
      setPingByDevId({});
      loadDetail(activeId);
    } else {
      setDetail(null);
    }
  }, [activeId]);

  const pinnedIdSet = useMemo(
    () => new Set((detail?.pins || []).map((p) => p.device_id)),
    [detail]
  );

  const unplacedDevices = useMemo(() => {
    const q = deviceQuery.trim().toLowerCase();
    return allDevices.filter((d) => {
      if (pinnedIdSet.has(d.id)) return false;
      if (roleFilter && d.role_name !== roleFilter) return false;
      if (q) {
        const hay = `${d.name} ${d.primary_ip4} ${d.location_name} ${d.role_name} ${d.rack_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allDevices, pinnedIdSet, deviceQuery, roleFilter]);

  const distinctRoles = useMemo(
    () => Array.from(new Set(allDevices.map((d) => d.role_name).filter(Boolean))).sort(),
    [allDevices]
  );

  const pinByDeviceId = useMemo(() => {
    const m: Record<number, FloorPlanPin> = {};
    for (const p of detail?.pins || []) {
      m[p.device_id] = p;
    }
    return m;
  }, [detail]);

  const selectedPin = selectedPinId != null ? pinByDeviceId[selectedPinId] ?? null : null;

  const readImageFile = (file: File, onLoaded: (dataUri: string) => void) => {
    if (file.size > 12 * 1024 * 1024) {
      setError("Image too large (max 12 MB). Export a compressed PNG/JPG or SVG.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") onLoaded(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSeedStarter = async (syncCad = false) => {
    try {
      const res = await api.seedStarterFloorPlans(syncCad);
      flash(
        syncCad
          ? `Starter Blueprint Sync complete: ${res.created} created, ${res.updated ?? 0} updated with starter zones.`
          : `Created ${res.created} starter campus blueprint(s).`
      );
      await loadList();
      if (detail) await loadDetail(detail.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to seed starter blueprints");
    }
  };

  const handleRemoveImage = async () => {
    if (!detail || !detail.image_data) return;
    if (!window.confirm(`Remove the background image from "${detail.name}"? Zones and pins are preserved.`)) return;
    try {
      await api.updateFloorPlan(detail.id, { image_data: "" });
      flash("Background floor plan image removed.");
      await loadDetail(detail.id);
      await loadList(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove image");
    }
  };

  const openEditPlanModal = () => {
    if (!detail) return;
    setEditPlanName(detail.name);
    setEditPlanSiteId(detail.site_id ? String(detail.site_id) : "");
    setEditPlanBuilding(detail.building);
    setEditPlanFloorLabel(detail.floor_label);
    setEditPlanDesc(detail.description);
    setEditPlanModalOpen(true);
  };

  const handleUpdateFloorPlanInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !editPlanName.trim()) return;
    try {
      await api.updateFloorPlan(detail.id, {
        name: editPlanName.trim(),
        site_id: editPlanSiteId ? Number(editPlanSiteId) : null,
        building: editPlanBuilding.trim(),
        floor_label: editPlanFloorLabel.trim(),
        description: editPlanDesc.trim(),
      });
      setEditPlanModalOpen(false);
      flash("Floor plan details updated.");
      await loadDetail(detail.id);
      await loadList(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    }
  };

  const handleDeleteFloorPlan = async () => {
    if (!detail) return;
    if (!window.confirm(`Delete floor plan "${detail.name}" and its pins/zones? (NetBox devices are NOT affected.)`)) return;
    try {
      await api.deleteFloorPlan(detail.id);
      setActiveId(null);
      setDetail(null);
      flash(`Deleted floor plan "${detail.name}".`);
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete floor plan");
    }
  };

  const handleClearAllPins = async () => {
    if (!detail || detail.pins.length === 0) return;
    if (!window.confirm(`Unpin all ${detail.pins.length} device(s) from "${detail.name}"? (NetBox devices are NOT affected.)`)) return;
    try {
      const res = await api.clearFloorPlanPins(detail.id);
      setSelectedPinId(null);
      flash(`Cleared ${res.cleared} pin(s) from "${detail.name}".`);
      await loadDetail(detail.id);
      await loadList(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear pins");
    }
  };

  const handleCreateFloorPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      const res = await api.createFloorPlan({
        name: newName.trim(),
        site_id: newSiteId ? Number(newSiteId) : null,
        building: newBuilding.trim(),
        floor_label: newFloorLabel.trim(),
        description: newDesc.trim(),
        image_data: newImageData,
      });
      setNewModalOpen(false);
      setNewName("");
      setNewFloorLabel("");
      setNewDesc("");
      setNewImageData("");
      flash(`Created floor plan "${res.name}".`);
      await loadList(res.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    }
  };

  const handleUploadImageForActive = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !detail) return;
    readImageFile(file, async (dataUri) => {
      try {
        await api.updateFloorPlan(detail.id, { image_data: dataUri });
        flash("Floor plan image uploaded & saved to PostgreSQL.");
        await loadDetail(detail.id);
        await loadList(detail.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Image upload failed");
      }
    });
    e.target.value = "";
  };

  const handleAutoPlace = async (rearrange = false) => {
    if (!detail) return;
    try {
      const res = await api.autoPlaceFloorPlan(detail.id, rearrange);
      flash(res.message || `Auto-placed ${res.placed} device(s) inside matching location zones.`);
      await loadDetail(detail.id);
      await loadList(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Auto-place failed");
    }
  };

  const handleLivePingFloor = async () => {
    if (!detail || detail.pins.length === 0) return;
    setPinging(true);
    setError(null);
    try {
      const res = await api.runBulkPing(
        detail.pins.map((p) => p.device_id),
        2,
        1
      );
      const map: Record<number, BulkPingItem> = {};
      for (const r of res.results) {
        map[r.device_id] = r;
      }
      setPingByDevId(map);
      flash(
        `Floor Ping Complete: ${res.summary.online} online · ${res.summary.offline} down · ${res.summary.no_ip} no IP`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Live floor ping failed");
    } finally {
      setPinging(false);
    }
  };

  const getRelativePct = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const x = Math.min(99, Math.max(1, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.min(99, Math.max(1, ((clientY - rect.top) / rect.height) * 100));
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  };

  const handleCanvasClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (!detail || !editMode || !placingDevice) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    if (!pt) return;
    try {
      await api.upsertFloorPlanPin(detail.id, placingDevice.id, pt.x, pt.y);
      flash(`Placed ${placingDevice.name} at (${pt.x}%, ${pt.y}%).`);
      setPlacingDevice(null);
      await loadDetail(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to place pin");
    }
  };

  const handlePinPointerDown = (e: React.PointerEvent, pin: FloorPlanPin) => {
    e.stopPropagation();
    setSelectedPinId(pin.device_id);
    if (!editMode) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDraggingDeviceId(pin.device_id);
    setDragCoords({ x: pin.x_pct, y: pin.y_pct });
  };

  const handlePinPointerMove = (e: React.PointerEvent) => {
    if (draggingDeviceId === null) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    if (pt) setDragCoords(pt);
  };

  const handlePinPointerUp = async () => {
    if (draggingDeviceId === null || !dragCoords || !detail) {
      setDraggingDeviceId(null);
      setDragCoords(null);
      return;
    }
    const devId = draggingDeviceId;
    const coords = dragCoords;
    setDraggingDeviceId(null);
    setDragCoords(null);
    try {
      await api.upsertFloorPlanPin(detail.id, devId, coords.x, coords.y);
      await loadDetail(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save pin position");
    }
  };

  const handleUnpin = async (deviceId: number) => {
    if (!detail) return;
    try {
      await api.deleteFloorPlanPin(detail.id, deviceId);
      setSelectedPinId(null);
      await loadDetail(detail.id);
      await loadList(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to unpin device");
    }
  };

  const openZoneModal = (zone?: FloorPlanZone, rect?: { x: number; y: number; w: number; h: number }) => {
    if (zone) {
      setEditingZoneId(zone.id);
      setZLocationId(zone.location_id ? String(zone.location_id) : "");
      setZLabel(zone.label);
      setZAreaCode(zone.area_code);
      setZX(zone.x_pct);
      setZY(zone.y_pct);
      setZW(zone.w_pct);
      setZH(zone.h_pct);
      setZColor(zone.color);
    } else {
      setEditingZoneId(null);
      setZLocationId("");
      setZLabel("");
      setZAreaCode("");
      setZX(rect ? rect.x : 10);
      setZY(rect ? rect.y : 10);
      setZW(rect ? rect.w : 22);
      setZH(rect ? rect.h : 22);
      setZColor(ZONE_COLORS[(detail?.zones.length ?? 0) % ZONE_COLORS.length]);
    }
    setZoneModalOpen(true);
  };

  // ---- Draw a new zone by dragging a rectangle on the canvas ----
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editMode || !drawMode || placingDevice) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrawStart(pt);
    setDrawRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawStart) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    if (!pt) return;
    setDrawRect({
      x: Math.min(drawStart.x, pt.x),
      y: Math.min(drawStart.y, pt.y),
      w: Math.abs(pt.x - drawStart.x),
      h: Math.abs(pt.y - drawStart.y),
    });
  };

  const handleCanvasPointerUp = () => {
    if (!drawStart) return;
    const rect = drawRect;
    setDrawStart(null);
    setDrawRect(null);
    if (rect && rect.w >= 2 && rect.h >= 2) {
      setDrawMode(false);
      openZoneModal(undefined, {
        x: Math.round(rect.x * 10) / 10,
        y: Math.round(rect.y * 10) / 10,
        w: Math.round(rect.w * 10) / 10,
        h: Math.round(rect.h * 10) / 10,
      });
    }
  };

  // ---- Move an existing zone by dragging it (short click = open editor) ----
  const handleZonePointerDown = (e: React.PointerEvent<HTMLDivElement>, z: FloorPlanZone) => {
    if (!editMode || placingDevice || drawMode) return;
    e.stopPropagation();
    const pt = getRelativePct(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setZoneDrag({ id: z.id, startX: pt.x, startY: pt.y, origX: z.x_pct, origY: z.y_pct });
    setZoneDragPos({ x: z.x_pct, y: z.y_pct });
  };

  const handleZonePointerMove = (e: React.PointerEvent<HTMLDivElement>, z: FloorPlanZone) => {
    if (!zoneDrag || zoneDrag.id !== z.id) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    if (!pt) return;
    const nx = Math.min(100 - z.w_pct, Math.max(0, zoneDrag.origX + (pt.x - zoneDrag.startX)));
    const ny = Math.min(100 - z.h_pct, Math.max(0, zoneDrag.origY + (pt.y - zoneDrag.startY)));
    setZoneDragPos({ x: Math.round(nx * 10) / 10, y: Math.round(ny * 10) / 10 });
  };

  const handleZonePointerUp = async (z: FloorPlanZone) => {
    if (!zoneDrag || zoneDrag.id !== z.id || !detail) return;
    const pos = zoneDragPos;
    setZoneDrag(null);
    setZoneDragPos(null);
    const moved = pos && (Math.abs(pos.x - z.x_pct) > 0.4 || Math.abs(pos.y - z.y_pct) > 0.4);
    if (!moved || !pos) {
      openZoneModal(z);
      return;
    }
    try {
      await api.updateFloorPlanZone(detail.id, z.id, {
        location_id: z.location_id,
        label: z.label,
        area_code: z.area_code,
        x_pct: pos.x,
        y_pct: pos.y,
        w_pct: z.w_pct,
        h_pct: z.h_pct,
        color: z.color,
      });
      await loadDetail(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to move zone");
    }
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !zLabel.trim()) return;
    const payload = {
      location_id: zLocationId ? Number(zLocationId) : null,
      label: zLabel.trim(),
      area_code: zAreaCode.trim(),
      x_pct: Number(zX),
      y_pct: Number(zY),
      w_pct: Number(zW),
      h_pct: Number(zH),
      color: zColor,
    };
    try {
      if (editingZoneId != null) {
        await api.updateFloorPlanZone(detail.id, editingZoneId, payload);
      } else {
        await api.createFloorPlanZone(detail.id, payload);
      }
      setZoneModalOpen(false);
      await loadDetail(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save location zone");
    }
  };

  const handleDeleteZone = async (zoneId: number) => {
    if (!detail) return;
    try {
      await api.deleteFloorPlanZone(detail.id, zoneId);
      setZoneModalOpen(false);
      await loadDetail(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete zone");
    }
  };

  const getPinPos = (pin: FloorPlanPin) => {
    if (draggingDeviceId === pin.device_id && dragCoords) {
      return dragCoords;
    }
    return { x: pin.x_pct, y: pin.y_pct };
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Map className="h-5 w-5 text-cyan-400" />
            <h1 className="text-xl font-semibold tracking-tight text-slate-100">
              Interactive Floor Plans & Live Spatial Topology
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Campus Floor Maps — name every room/zone, pin NetBox devices, visualize physical cable
            topology directly on the floor plan, and run live reachability sweeps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => handleSeedStarter(true)}
            title="Create a starter demo campus blueprint with common NetBox room zones"
            className="inline-flex items-center gap-1.5 rounded-md border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 font-medium text-violet-200 hover:bg-violet-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Load Starter Blueprint
          </button>
          <button
            type="button"
            onClick={() => setNewModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 font-medium text-cyan-200 hover:bg-cyan-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            New Floor Plan
          </button>
        </div>
      </div>

      {error && (
        <div className="noc-card border-rose-500/40 p-3 text-xs text-rose-200">{error}</div>
      )}
      {notice && (
        <div className="noc-card border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {/* Floor Tabs */}
      {plans.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {plans.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActiveId(p.id)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                activeId === p.id
                  ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-200"
                  : "border-slate-800 bg-noc-surface text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              <span>{p.name}</span>
              <span className="ml-2 font-mono text-[10px] text-slate-400">
                ({p.pin_count} pins)
              </span>
            </button>
          ))}
        </div>
      )}

      {loading && plans.length === 0 ? (
        <div className="noc-card p-8 text-center text-xs text-slate-400">
          Loading floor plans...
        </div>
      ) : !detail ? (
        <div className="noc-card p-10 text-center space-y-3">
          <Map className="mx-auto h-10 w-10 text-slate-600" />
          <div className="text-sm font-medium text-slate-200">No floor plans created yet</div>
          <p className="mx-auto max-w-md text-xs text-slate-400">
            Click <strong>Load Starter Blueprint</strong> to instantly create a demo campus
            blueprint (Server Room, Engineering, Finance, Lobby, Warehouse, Security) — or click{" "}
            <strong>New Floor Plan</strong> to upload your own PNG/JPG/SVG CAD drawing.
          </p>
        </div>
      ) : (
        <>
          {/* Active Floor Toolbar */}
          <div className="noc-card flex flex-wrap items-center justify-between gap-2.5 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditMode((v) => !v);
                  setPlacingDevice(null);
                  setDrawMode(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-medium ${
                  editMode
                    ? "border-amber-500/60 bg-amber-500/20 text-amber-200"
                    : "border-slate-700 bg-noc-bg text-slate-200 hover:border-slate-600"
                }`}
              >
                {editMode ? <Eye className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
                {editMode ? "Done Editing" : "Edit Layout"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditMode(true);
                  setPlacingDevice(null);
                  setDrawMode((v) => !v);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-medium ${
                  drawMode
                    ? "border-violet-400/70 bg-violet-500/25 text-violet-100"
                    : "border-violet-500/40 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20"
                }`}
              >
                <Square className="h-3.5 w-3.5" />
                {drawMode ? "Drag on map to draw..." : "Draw Zone"}
              </button>

              <input
                ref={imageUploadRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={handleUploadImageForActive}
              />
              <button
                type="button"
                onClick={() => imageUploadRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-noc-bg px-3 py-1.5 text-slate-200 hover:border-cyan-500/40"
              >
                <Upload className="h-3.5 w-3.5 text-cyan-400" />
                {detail.image_data ? "Replace Image" : "Upload Image"}
              </button>

              {detail.image_data && (
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  title="Remove uploaded background image"
                  className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-rose-200 hover:bg-rose-500/20"
                >
                  <ImageOff className="h-3.5 w-3.5" />
                  Remove Image
                </button>
              )}

              <button
                type="button"
                onClick={() => handleAutoPlace(false)}
                className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-cyan-200 hover:bg-cyan-500/20"
              >
                <MapPin className="h-3.5 w-3.5" />
                Auto-Place Devices
              </button>

              {detail.pins.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => handleAutoPlace(true)}
                    title="Re-layout all zone-matched devices neatly (respecting overlapping/nested rooms)"
                    className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-sky-200 hover:bg-sky-500/20"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Re-Arrange Pins
                  </button>
                  <button
                    type="button"
                    onClick={handleClearAllPins}
                    title="Unpin all devices from this floor plan"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-noc-bg px-2.5 py-1.5 text-slate-300 hover:border-rose-500/40 hover:text-rose-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear Pins
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={pinging || detail.pins.length === 0}
                onClick={handleLivePingFloor}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <Activity className={`h-3.5 w-3.5 ${pinging ? "animate-pulse" : ""}`} />
                {pinging ? "Pinging Floor..." : "Live Ping Floor"}
              </button>

              <button
                type="button"
                onClick={openEditPlanModal}
                title="Edit floor plan name, site, building, or description"
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-noc-bg px-2.5 py-1.5 text-slate-300 hover:border-cyan-500/40"
              >
                <Settings className="h-3.5 w-3.5" />
                Plan Info
              </button>

              <button
                type="button"
                onClick={handleDeleteFloorPlan}
                title="Delete this floor plan"
                className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Plan
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-300">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showCables}
                  onChange={(e) => setShowCables(e.target.checked)}
                />
                <span>Cables ({detail.edges.length})</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showZones}
                  onChange={(e) => setShowZones(e.target.checked)}
                />
                <span>Zones ({detail.zones.length})</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                />
                <span>Labels</span>
              </label>

              {/* Zoom & Fullscreen Controls */}
              <div className="flex items-center gap-1 border-l border-slate-800 pl-2">
                <button
                  type="button"
                  onClick={() => setZoomPct((z) => Math.max(100, z - 25))}
                  title="Zoom Out"
                  className="rounded border border-slate-700 bg-noc-bg p-1 text-slate-300 hover:border-cyan-500/40"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPct(100)}
                  title="Reset Zoom"
                  className="rounded border border-slate-700 bg-noc-bg px-1.5 py-0.5 font-mono text-[10px] text-cyan-300"
                >
                  {zoomPct}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPct((z) => Math.min(300, z + 25))}
                  title="Zoom In"
                  className="rounded border border-slate-700 bg-noc-bg p-1 text-slate-300 hover:border-cyan-500/40"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title="Toggle Fullscreen Floor Plan"
                  className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-1 font-medium text-cyan-200 hover:bg-cyan-500/25"
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  {isFullscreen ? "Exit" : "Fullscreen"}
                </button>
              </div>
            </div>
          </div>

          {placingDevice && editMode && (
            <div className="flex items-center justify-between rounded-md border border-cyan-500/50 bg-cyan-500/15 px-4 py-2 text-xs text-cyan-100">
              <span>
                Click anywhere on the floor plan canvas to place{" "}
                <strong className="font-mono">{placingDevice.name}</strong>
              </span>
              <button
                type="button"
                onClick={() => setPlacingDevice(null)}
                className="rounded border border-cyan-400/40 px-2 py-0.5 text-[11px]"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Main Spatial Canvas + Right Drawer */}
          <div className="grid gap-4 xl:grid-cols-12">
            {/* Interactive Canvas (supports Fullscreen + Zoom Scroll for dense CAD blueprints) */}
            <div
              ref={mapPanelRef}
              className={`noc-card flex flex-col overflow-hidden p-3 ${
                isFullscreen ? "h-screen w-screen bg-noc-bg" : "xl:col-span-9"
              }`}
            >
              {isFullscreen && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2 text-xs">
                  <div className="font-mono font-semibold text-cyan-300">
                    {detail.name} · {detail.pins.length} pins · {detail.zones.length} zones
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowLabels((v) => !v)}
                      className="rounded border border-slate-700 bg-noc-surface px-2 py-1 text-slate-200"
                    >
                      {showLabels ? "Hide Labels" : "Show Labels"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoomPct((z) => Math.max(100, z - 25))}
                      className="rounded border border-slate-700 bg-noc-surface p-1 text-slate-200"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-mono text-[11px] text-cyan-300">{zoomPct}%</span>
                    <button
                      type="button"
                      onClick={() => setZoomPct((z) => Math.min(300, z + 25))}
                      className="rounded border border-slate-700 bg-noc-surface p-1 text-slate-200"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-500/20 px-2.5 py-1 text-amber-200"
                    >
                      <Minimize2 className="h-3.5 w-3.5" />
                      Exit Fullscreen
                    </button>
                  </div>
                </div>
              )}

              <div className={`overflow-auto rounded-lg ${isFullscreen ? "flex-1" : ""}`}>
                <div
                  ref={canvasRef}
                  onClick={handleCanvasClick}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  className={`relative overflow-hidden rounded-lg border select-none ${editMode ? "touch-none" : ""} ${
                    (placingDevice || drawMode) && editMode
                      ? "cursor-crosshair border-cyan-500/60"
                      : "cursor-default border-slate-800"
                  }`}
                  style={{
                    width: `${zoomPct}%`,
                    aspectRatio: "16 / 9",
                    backgroundColor: "#070c17",
                    backgroundImage: detail.image_data
                      ? undefined
                      : "linear-gradient(to right, rgba(30,41,59,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(30,41,59,0.45) 1px, transparent 1px)",
                    backgroundSize: detail.image_data ? undefined : "4% 6.4%",
                  }}
                >
                  {/* Uploaded Floor Plan Image (1:1 aligned to 16:9 CAD aspect ratio) */}
                  {detail.image_data && (
                    <img
                      src={detail.image_data}
                      alt={detail.name}
                      draggable={false}
                      className="pointer-events-none absolute inset-0 h-full w-full object-fill opacity-95"
                    />
                  )}

                {/* Named Location Zones Layer */}
                {/* Named Location Zones Layer (sorted largest -> smallest so overlapping/nested sub-rooms always stay clickable on top!) */}
                {showZones &&
                  [...detail.zones]
                    .sort((a, b) => b.w_pct * b.h_pct - a.w_pct * a.h_pct)
                    .map((z, idx) => {
                      const zx = zoneDrag?.id === z.id && zoneDragPos ? zoneDragPos.x : z.x_pct;
                      const zy = zoneDrag?.id === z.id && zoneDragPos ? zoneDragPos.y : z.y_pct;
                      const interactive = editMode && !placingDevice && !drawMode;
                      const isNested = detail.zones.some(
                        (other) =>
                          other.id !== z.id &&
                          other.w_pct * other.h_pct > z.w_pct * z.h_pct &&
                          zx >= other.x_pct - 1 &&
                          zy >= other.y_pct - 1 &&
                          zx + z.w_pct <= other.x_pct + other.w_pct + 1 &&
                          zy + z.h_pct <= other.y_pct + other.h_pct + 1
                      );
                      return (
                        <div
                          key={z.id}
                          onPointerDown={(e) => handleZonePointerDown(e, z)}
                          onPointerMove={(e) => handleZonePointerMove(e, z)}
                          onPointerUp={() => handleZonePointerUp(z)}
                          title={interactive ? "Drag to move · click to edit (overlapping rooms supported)" : z.label}
                          style={{
                            left: `${zx}%`,
                            top: `${zy}%`,
                            width: `${z.w_pct}%`,
                            height: `${z.h_pct}%`,
                            borderColor: z.color,
                            backgroundColor: isNested ? `${z.color}2b` : `${z.color}16`,
                            zIndex: 1 + idx,
                          }}
                          className={`absolute rounded-md ${isNested ? "border-2 border-dashed shadow-md" : "border-2"} ${
                            interactive ? "cursor-move hover:brightness-125" : "pointer-events-none"
                          } ${zoneDrag?.id === z.id ? "ring-2 ring-white/60" : ""}`}
                        >
                          <div
                            style={{ backgroundColor: z.color }}
                            className="inline-flex max-w-full items-center gap-1 truncate rounded-br px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950"
                          >
                            <span>{z.area_code || "LOC"}</span>
                            <span className="truncate font-sans font-semibold">{z.label}</span>
                          </div>
                        </div>
                      );
                    })}

                {/* Live draw-zone rectangle preview */}
                {drawRect && (
                  <div
                    className="pointer-events-none absolute z-50 rounded-md border-2 border-dashed border-violet-300 bg-violet-400/15"
                    style={{
                      left: `${drawRect.x}%`,
                      top: `${drawRect.y}%`,
                      width: `${drawRect.w}%`,
                      height: `${drawRect.h}%`,
                    }}
                  />
                )}

                {/* Live SVG Physical Cable Topology Overlay */}
                {showCables && (
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 z-30 h-full w-full"
                  >
                    {detail.edges.map((edge) => {
                      const pA = pinByDeviceId[edge.from_device_id];
                      const pB = pinByDeviceId[edge.to_device_id];
                      if (!pA || !pB) return null;
                      const posA = getPinPos(pA);
                      const posB = getPinPos(pB);
                      const isHighlighted =
                        selectedPinId === edge.from_device_id ||
                        selectedPinId === edge.to_device_id;
                      return (
                        <line
                          key={edge.cable_id}
                          x1={posA.x}
                          y1={posA.y}
                          x2={posB.x}
                          y2={posB.y}
                          stroke={edge.color}
                          strokeWidth={isHighlighted ? 0.55 : edge.cable_class === "TRK" ? 0.42 : 0.25}
                          strokeOpacity={isHighlighted ? 0.98 : 0.72}
                          strokeDasharray={edge.cable_class === "CAM" ? "0.9,0.5" : undefined}
                        />
                      );
                    })}
                  </svg>
                )}

                {/* Draggable Device Pins Layer */}
                {detail.pins.map((pin) => {
                  const pos = getPinPos(pin);
                  const live = pingByDevId[pin.device_id];
                  const isSel = selectedPinId === pin.device_id;
                  const ringColor = live
                    ? live.state === "online"
                      ? "#10b981"
                      : live.state === "offline"
                        ? "#f43f5e"
                        : "#64748b"
                    : `#${pin.role_color.replace("#", "")}`;

                  return (
                    <div
                      key={pin.device_id}
                      onPointerDown={(e) => handlePinPointerDown(e, pin)}
                      onPointerMove={handlePinPointerMove}
                      onPointerUp={handlePinPointerUp}
                      style={{
                        left: `${pos.x}%`,
                        top: `${pos.y}%`,
                        transform: "translate(-50%, -50%)",
                      }}
                      title={`${pin.name} (${pin.role_name}) ${pin.primary_ip4}`}
                      className={`absolute z-40 flex flex-col items-center ${
                        editMode ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
                      }`}
                    >
                      <div
                        style={{
                          borderColor: ringColor,
                          boxShadow: isSel
                            ? `0 0 0 3px rgba(6, 182, 212, 0.55)`
                            : live?.state === "online"
                              ? "0 0 10px rgba(16, 185, 129, 0.75)"
                              : live?.state === "offline"
                                ? "0 0 10px rgba(244, 63, 94, 0.85)"
                                : undefined,
                        }}
                        className="flex h-5 w-5 items-center justify-center rounded-full border-2 bg-slate-950/95 text-[9px] font-bold text-white"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: ringColor }}
                        />
                      </div>
                      {showLabels && (
                        <div className="mt-0.5 max-w-[110px] truncate rounded bg-slate-950/90 px-1 py-0.2 font-mono text-[9px] font-medium text-slate-100 ring-1 ring-slate-700/80">
                          {pin.name}
                          {live?.avg_rtt_ms != null ? ` ${live.avg_rtt_ms}ms` : ""}
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              </div>

              {/* Legend Strip */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <div className="flex flex-wrap items-center gap-3 font-mono">
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-4 rounded bg-[#2196f3]" /> TRK Backbone
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-4 rounded bg-[#4caf50]" /> SRV Server/NVR
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-4 rounded bg-[#f44336]" /> CAM CCTV
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-4 rounded bg-[#9e9e9e]" /> ACC Desk/IPP
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-500">
                  {detail.building} · {detail.floor_label}
                </span>
              </div>
            </div>

            {/* Right Sidebar Drawer: Edit Tools OR Selected Device Inspector */}
            <div className="noc-card flex flex-col gap-4 p-4 xl:col-span-3">
              {selectedPin && (
                <div className="rounded-lg border border-cyan-500/40 bg-noc-bg/90 p-3 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/devices/${selectedPin.device_id}`}
                        className="block truncate font-mono text-sm font-semibold text-cyan-300 hover:underline"
                      >
                        {selectedPin.name}
                      </Link>
                      <div className="text-[11px] text-slate-400">
                        {selectedPin.role_name} · {selectedPin.location_name || selectedPin.site_name}
                      </div>
                    </div>
                    <StatusPill status={selectedPin.status} />
                  </div>

                  <div className="font-mono text-[11px] text-slate-300 space-y-0.5">
                    <div>IP: {selectedPin.primary_ip4 || "—"}</div>
                    <div>Model: {selectedPin.model || "—"}</div>
                    {selectedPin.rack_name && <div>Rack: {selectedPin.rack_name}</div>}
                    {pingByDevId[selectedPin.device_id] && (
                      <div
                        className={
                          pingByDevId[selectedPin.device_id].state === "online"
                            ? "text-emerald-300"
                            : "text-rose-300"
                        }
                      >
                        Live Ping: {pingByDevId[selectedPin.device_id].state.toUpperCase()}
                        {pingByDevId[selectedPin.device_id].avg_rtt_ms != null
                          ? ` (${pingByDevId[selectedPin.device_id].avg_rtt_ms} ms)`
                          : ""}
                      </div>
                    )}
                  </div>

                  {selectedPin.external_links.length > 0 && (
                    <div className="border-t border-slate-800 pt-2">
                      <div className="font-mono text-[10px] uppercase text-slate-500">
                        Off-Floor / External Uplinks
                      </div>
                      <div className="mt-1 space-y-1 font-mono text-[10px] text-slate-300">
                        {selectedPin.external_links.map((lk, i) => (
                          <div key={i} className="truncate">
                            <Cable className="mr-1 inline h-3 w-3 text-cyan-400" />
                            {lk.local_port} ↔ {lk.peer_name} [{lk.remote_port}]
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedPin.primary_ip4 && (
                      <button
                        type="button"
                        onClick={() =>
                          setToolModal({
                            open: true,
                            mode: "ping",
                            ip: selectedPin.primary_ip4,
                            name: selectedPin.name,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] text-emerald-200"
                      >
                        <Activity className="h-3 w-3" />
                        Ping
                      </button>
                    )}
                    <Link
                      to={`/path-trace?source=${selectedPin.device_id}`}
                      className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-1 text-[11px] text-cyan-200"
                    >
                      <GitBranch className="h-3 w-3" />
                      Trace
                    </Link>
                    <Link
                      to={`/labels?mode=devices&device=${selectedPin.device_id}`}
                      className="inline-flex items-center gap-1 rounded border border-teal-500/40 bg-teal-500/15 px-2 py-1 text-[11px] text-teal-200"
                    >
                      <QrCode className="h-3 w-3" />
                      QR
                    </Link>
                    {editMode && (
                      <button
                        type="button"
                        onClick={() => handleUnpin(selectedPin.device_id)}
                        className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] text-rose-200"
                      >
                        <Trash2 className="h-3 w-3" />
                        Unpin
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Zones Quick Actions (Edit Mode) */}
              {editMode && (
                <div className="space-y-2 border-b border-slate-800 pb-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                      Named Location Zones
                    </span>
                    <button
                      type="button"
                      onClick={() => openZoneModal()}
                      className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[11px] text-cyan-200"
                    >
                      <Plus className="h-3 w-3" />
                      Add Zone
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Drag a room box to move it, click it to rename/resize/delete, or use{" "}
                    <strong>Draw Zone</strong> and drag a rectangle on the map.
                  </p>
                </div>
              )}

              {/* Unplaced Devices Picker */}
              <div className="flex min-h-0 flex-1 flex-col space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    <Layers className="h-3.5 w-3.5 text-cyan-400" />
                    Unplaced Devices ({unplacedDevices.length})
                  </span>
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={deviceQuery}
                    onChange={(e) => setDeviceQuery(e.target.value)}
                    placeholder="Filter switch, cam, PC, room..."
                    className="noc-input w-full !pl-8 py-1 text-xs"
                  />
                </div>

                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="noc-input py-1 text-xs"
                >
                  <option value="">All Roles</option>
                  {distinctRoles.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>

                <div className="max-h-72 flex-1 space-y-1.5 overflow-y-auto pr-1">
                  {unplacedDevices.slice(0, 80).map((d) => {
                    const isPlacing = placingDevice?.id === d.id;
                    return (
                      <div
                        key={d.id}
                        className={`flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-xs ${
                          isPlacing
                            ? "border-cyan-400 bg-cyan-500/20"
                            : "border-slate-800 bg-noc-bg/70"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono font-medium text-slate-200">
                            {d.name}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">
                            {d.role_name} · {d.location_name || d.site_name}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditMode(true);
                            setPlacingDevice(isPlacing ? null : d);
                          }}
                          className="shrink-0 rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] text-cyan-200 hover:bg-cyan-500/25"
                        >
                          {isPlacing ? "Click Map" : "Place"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Modal: Create New Floor Plan */}
      {newModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateFloorPlan}
            className="w-full max-w-md space-y-3.5 rounded-lg border border-slate-700 bg-noc-surface p-5 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <span className="text-sm font-semibold text-slate-100">Create New Floor Plan</span>
              <button type="button" onClick={() => setNewModalOpen(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-slate-300">Floor Plan Name *</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. F1 — Underground Warehouse"
                className="noc-input mt-1 w-full text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-300">Site</label>
                <select
                  value={newSiteId}
                  onChange={(e) => setNewSiteId(e.target.value)}
                  className="noc-input mt-1 w-full text-xs"
                >
                  <option value="">Any Site</option>
                  {sites.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-300">Floor / Level</label>
                <input
                  type="text"
                  value={newFloorLabel}
                  onChange={(e) => setNewFloorLabel(e.target.value)}
                  placeholder="Second Floor (F2)"
                  className="noc-input mt-1 w-full text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-300">Building / Zone</label>
              <input
                type="text"
                value={newBuilding}
                onChange={(e) => setNewBuilding(e.target.value)}
                className="noc-input mt-1 w-full text-xs"
              />
            </div>
            <div>
              <label className="block text-slate-300">
                Optional Floor Plan Image (PNG / JPG / SVG)
              </label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) readImageFile(f, setNewImageData);
                }}
                className="mt-1 block w-full text-[11px] text-slate-300"
              />
            </div>
            <div>
              <label className="block text-slate-300">Description</label>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="noc-input mt-1 w-full text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded border border-cyan-500/40 bg-cyan-500/20 px-4 py-1.5 font-medium text-cyan-200"
              >
                Create Floor Plan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add / Edit Named Location Zone */}
      {zoneModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveZone}
            className="w-full max-w-md space-y-3.5 rounded-lg border border-slate-700 bg-noc-surface p-5 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <span className="text-sm font-semibold text-slate-100">
                {editingZoneId != null ? "Edit Named Location Zone" : "Add Named Location Zone"}
              </span>
              <button type="button" onClick={() => setZoneModalOpen(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-slate-300">Link to NetBox Location (for Auto-Place)</label>
              <select
                value={zLocationId}
                onChange={(e) => {
                  const val = e.target.value;
                  setZLocationId(val);
                  const found = locations.find((l) => String(l.id) === val);
                  if (found) {
                    setZLabel(found.name);
                    setZAreaCode(found.area_code);
                  }
                }}
                className="noc-input mt-1 w-full text-xs"
              >
                <option value="">Custom Room / Unlinked</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={String(loc.id)}>
                    {loc.name} [{loc.area_code}] · {loc.site_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-slate-300">Room / Zone Label *</label>
                <input
                  type="text"
                  required
                  value={zLabel}
                  onChange={(e) => setZLabel(e.target.value)}
                  className="noc-input mt-1 w-full text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-300">Area Code</label>
                <input
                  type="text"
                  value={zAreaCode}
                  onChange={(e) => setZAreaCode(e.target.value.toUpperCase())}
                  placeholder="IT / FLX"
                  className="noc-input mt-1 w-full font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div>
                <label className="block text-slate-400">X (%)</label>
                <input
                  type="number" step="any"
                  min={0}
                  max={95}
                  value={zX}
                  onChange={(e) => setZX(Number(e.target.value))}
                  className="noc-input mt-1 w-full font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-400">Y (%)</label>
                <input
                  type="number" step="any"
                  min={0}
                  max={95}
                  value={zY}
                  onChange={(e) => setZY(Number(e.target.value))}
                  className="noc-input mt-1 w-full font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-400">Width %</label>
                <input
                  type="number" step="any"
                  min={4}
                  max={100}
                  value={zW}
                  onChange={(e) => setZW(Number(e.target.value))}
                  className="noc-input mt-1 w-full font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-400">Height %</label>
                <input
                  type="number" step="any"
                  min={4}
                  max={100}
                  value={zH}
                  onChange={(e) => setZH(Number(e.target.value))}
                  className="noc-input mt-1 w-full font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300">Zone Color</label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {ZONE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setZColor(c)}
                    style={{ backgroundColor: c }}
                    className={`h-6 w-6 rounded-full border-2 ${
                      zColor === c ? "border-white scale-110" : "border-transparent"
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              {editingZoneId != null ? (
                <button
                  type="button"
                  onClick={() => handleDeleteZone(editingZoneId)}
                  className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Zone
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setZoneModalOpen(false)}
                  className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded border border-cyan-500/40 bg-cyan-500/20 px-4 py-1.5 font-medium text-cyan-200"
                >
                  Save Zone
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Edit Floor Plan Info */}
      {editPlanModalOpen && detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleUpdateFloorPlanInfo}
            className="w-full max-w-md space-y-3.5 rounded-lg border border-slate-700 bg-noc-surface p-5 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <span className="text-sm font-semibold text-slate-100">Edit Floor Plan Info</span>
              <button type="button" onClick={() => setEditPlanModalOpen(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-slate-300">Floor Plan Name *</label>
              <input
                type="text"
                required
                value={editPlanName}
                onChange={(e) => setEditPlanName(e.target.value)}
                className="noc-input mt-1 w-full text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-300">Site</label>
                <select
                  value={editPlanSiteId}
                  onChange={(e) => setEditPlanSiteId(e.target.value)}
                  className="noc-input mt-1 w-full text-xs"
                >
                  <option value="">Any / Unassigned</option>
                  {sites.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-300">Floor Label</label>
                <input
                  type="text"
                  value={editPlanFloorLabel}
                  onChange={(e) => setEditPlanFloorLabel(e.target.value)}
                  className="noc-input mt-1 w-full text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-300">Building / Wing</label>
              <input
                type="text"
                value={editPlanBuilding}
                onChange={(e) => setEditPlanBuilding(e.target.value)}
                className="noc-input mt-1 w-full text-xs"
              />
            </div>
            <div>
              <label className="block text-slate-300">Description</label>
              <textarea
                rows={2}
                value={editPlanDesc}
                onChange={(e) => setEditPlanDesc(e.target.value)}
                className="noc-input mt-1 w-full text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditPlanModalOpen(false)}
                className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded border border-cyan-500/40 bg-cyan-500/20 px-4 py-1.5 font-medium text-cyan-200"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {toolModal.ip && (
        <NetworkToolsModal
          isOpen={toolModal.open}
          mode={toolModal.mode}
          target={toolModal.ip}
          deviceName={toolModal.name}
          onClose={() => setToolModal((prev) => ({ ...prev, open: false }))}
        />
      )}
    </div>
  );
}
