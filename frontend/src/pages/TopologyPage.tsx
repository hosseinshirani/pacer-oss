import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, authFetch } from "../api/client";
import { Link } from "react-router-dom";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import dagre from "dagre";
import {
  Activity,
  Box,
  Camera,
  Check,
  ChevronDown,
  ExternalLink,
  EyeOff,
  GitBranch,
  HardDrive,
  Maximize2,
  Minimize2,
  Monitor,
  Network,
  Phone,
  Printer,
  QrCode,
  RefreshCw,
  Route,
  Router,
  Search,
  Server,
  Tag,
  Wifi,
  X,
  Zap,
} from "lucide-react";
import { NetworkToolsModal, type ToolMode } from "../components/NetworkToolsModal";

interface TopoNodeData extends Record<string, unknown> {
  device_id: number;
  name: string;
  status: string;
  role: string;
  role_slug: string;
  role_color: string;
  site: string;
  location: string;
  rack: string;
  primary_ip4: string;
  model: string;
  rankdir?: "TB" | "LR";
  liveState?: "online" | "offline" | "no_ip" | string;
  liveRttMs?: number | null;
  dimmed?: boolean;
  highlighted?: boolean;
}

interface TopoEdgeRaw {
  id: string;
  source: string;
  target: string;
  source_port: string;
  target_port: string;
  label: string;
  cable_type: string;
  cable_color: string;
}

interface TopoResponse {
  nodes: (TopoNodeData & { id: string })[];
  edges: TopoEdgeRaw[];
  filters: { sites: string[]; roles: string[] };
}

function getRoleIcon(role: string) {
  const r = role.toLowerCase();
  if (r.includes("cctv") || r.includes("camera")) return Camera;
  if (r.includes("workstation") || r.includes("pc") || r.includes("endpoint")) return Monitor;
  if (r.includes("ipp") || r.includes("phone") || r.includes("voip")) return Phone;
  if (r.includes("server")) return Server;
  if (r.includes("printer")) return Printer;
  if (r.includes("access point") || r.includes("wifi") || r.includes("radio")) return Wifi;
  if (r.includes("nvr")) return HardDrive;
  if (r.includes("router") || r.includes("firewall")) return Router;
  if (r.includes("power") || r.includes("ups")) return Zap;
  if (r.includes("switch") || r.includes("core")) return Network;
  return Box;
}

function edgeStrokeColor(srcRole: string, tgtRole: string): string {
  const pair = `${srcRole} ${tgtRole}`.toLowerCase();
  if (pair.includes("cctv")) return "#f87171";
  if (pair.includes("server") || pair.includes("storage") || pair.includes("nvr")) return "#34d399";
  const infra = (r: string) =>
    r.includes("core") || r.includes("distribution") || r.includes("router") || r.includes("radio");
  if (infra(srcRole.toLowerCase()) && infra(tgtRole.toLowerCase())) return "#38bdf8";
  return "#475569";
}

function DeviceNode({ data, selected }: NodeProps<Node<TopoNodeData>>) {
  const Icon = getRoleIcon(data.role || "");
  const isLR = data.rankdir === "LR";
  const isOnline =
    data.liveState === "online"
      ? true
      : data.liveState === "offline"
        ? false
        : (data.status || "").toLowerCase() === "active";

  const borderClass = data.highlighted
    ? "border-cyan-400 ring-2 ring-cyan-400/50 bg-cyan-950/90"
    : selected
      ? "border-cyan-400 bg-slate-900"
      : data.liveState === "offline"
        ? "border-rose-500/80 bg-rose-950/50"
        : data.liveState === "online"
          ? "border-emerald-500/60 bg-slate-900/95"
          : "border-slate-700 bg-slate-900/95 hover:border-cyan-500/70";

  return (
    <div
      className={`group relative w-44 rounded-lg border px-2.5 py-2 shadow-lg transition-all ${borderClass} ${
        data.dimmed ? "opacity-20" : "opacity-100"
      }`}
    >
      <Handle
        type="target"
        position={isLR ? Position.Left : Position.Top}
        className="!h-2 !w-2 !bg-cyan-500"
      />

      <div className="flex items-center gap-2">
        <div
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-700 bg-slate-800/90 text-cyan-300"
          style={data.role_color ? { borderColor: `#${data.role_color}88` } : undefined}
        >
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                isOnline ? "bg-emerald-400" : "bg-rose-400"
              }`}
            />
            <span className="truncate font-mono text-[11px] font-semibold text-slate-100">
              {data.name}
            </span>
          </div>
          <div className="truncate font-mono text-[10px] text-slate-400">
            {data.liveRttMs != null
              ? `${data.liveRttMs}ms · ${data.primary_ip4.split("/")[0]}`
              : data.primary_ip4
                ? data.primary_ip4.split("/")[0]
                : data.role || "Device"}
          </div>
        </div>
      </div>

      {/* Hover Tooltip (desktop) */}
      <div className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 hidden w-56 -translate-x-1/2 rounded-md border border-slate-700 bg-slate-950/95 p-2.5 text-[11px] shadow-2xl sm:group-hover:block">
        <div className="font-mono font-semibold text-cyan-300">{data.name}</div>
        <div className="mt-1 space-y-0.5 text-slate-300">
          <div>Role: <span className="text-slate-100">{data.role || "—"}</span></div>
          <div>IP: <span className="font-mono text-cyan-200">{data.primary_ip4 || "—"}</span></div>
          <div>Site: <span className="text-slate-100">{data.site || "—"}</span></div>
          {data.location && <div>Location: <span className="text-slate-100">{data.location}</span></div>}
          {data.model && <div className="truncate">Model: <span className="text-slate-400">{data.model}</span></div>}
        </div>
      </div>

      <Handle
        type="source"
        position={isLR ? Position.Right : Position.Bottom}
        className="!h-2 !w-2 !bg-emerald-500"
      />
    </div>
  );
}

const nodeTypes = { device: DeviceNode };

function getPyramidTier(role: string, name: string): number {
  const r = (role || "").toLowerCase();
  const n = (name || "").toLowerCase();
  // Tier 0 (Pyramid Apex): Core Switches, Routers, Firewalls
  if (
    r.includes("core") ||
    r.includes("router") ||
    r.includes("firewall") ||
    n.includes("core")
  ) {
    return 0;
  }
  // Tier 1 (Core Compute & Recording right under Core): Servers, NVRs, Storage, UPS
  if (
    r.includes("server") ||
    r.includes("nvr") ||
    r.includes("storage") ||
    r.includes("nas") ||
    r.includes("ups") ||
    r.includes("power")
  ) {
    return 1;
  }
  // Tier 2 (Distribution / Access Switches, Radios, WiFi APs)
  if (
    r.includes("distribution") ||
    r.includes("switch") ||
    r.includes("radio") ||
    r.includes("access point") ||
    r.includes("wifi") ||
    r.includes("wireless")
  ) {
    return 2;
  }
  // Tier 3 (Wide Pyramid Base: Cameras, IP Phones, PCs, Printers, etc.)
  return 3;
}

function applyPyramidLayout(
  nodes: Node<TopoNodeData>[],
  edges: Edge[]
): { nodes: Node<TopoNodeData>[]; edges: Edge[] } {
  const tierById = new Map<string, number>();
  const buckets: Map<number, Node<TopoNodeData>[]> = new Map([
    [0, []],
    [1, []],
    [2, []],
    [3, []],
  ]);

  for (const n of nodes) {
    const t = getPyramidTier(n.data.role || "", n.data.name || "");
    tierById.set(n.id, t);
    buckets.get(t)!.push(n);
  }

  // Normalize edges so higher tier (smaller number) is ALWAYS the source (exits bottom -> enters top)
  const orientedEdges: Edge[] = edges.map((e) => {
    const ts = tierById.get(e.source) ?? 3;
    const tt = tierById.get(e.target) ?? 3;
    if (ts > tt) {
      return { ...e, source: e.target, target: e.source };
    }
    return e;
  });

  // Parent lookup for barycenter horizontal ordering
  const parentsOf = new Map<string, string[]>();
  for (const e of orientedEdges) {
    const list = parentsOf.get(e.target) || [];
    list.push(e.source);
    parentsOf.set(e.target, list);
  }

  const placedX = new Map<string, number>();
  const positioned = new Map<string, { x: number; y: number }>();

  const NODE_W = 196;
  const GAP_X = 36;
  const TIER_GAP_Y = 175;
  const SUBROW_GAP_Y = 96;
  const MAX_PER_ROW = [6, 9, 11, 14];

  let currentY = 0;

  for (const tier of [0, 1, 2, 3]) {
    const list = buckets.get(tier) || [];
    if (list.length === 0) continue;

    // Sort nodes by average parent X (to drop links straight down), then role & name
    list.sort((a, b) => {
      const pa = (parentsOf.get(a.id) || []).map((id) => placedX.get(id)).filter((v): v is number => v !== undefined);
      const pb = (parentsOf.get(b.id) || []).map((id) => placedX.get(id)).filter((v): v is number => v !== undefined);
      const avgA = pa.length ? pa.reduce((s, v) => s + v, 0) / pa.length : Number.POSITIVE_INFINITY;
      const avgB = pb.length ? pb.reduce((s, v) => s + v, 0) / pb.length : Number.POSITIVE_INFINITY;
      if (avgA !== avgB) return avgA - avgB;
      const roleDiff = (a.data.role || "").localeCompare(b.data.role || "");
      if (roleDiff !== 0) return roleDiff;
      return (a.data.name || "").localeCompare(b.data.name || "");
    });

    const maxCols = MAX_PER_ROW[tier];
    const rowCount = Math.ceil(list.length / maxCols);
    for (let r = 0; r < rowCount; r++) {
      const rowNodes = list.slice(r * maxCols, (r + 1) * maxCols);
      const totalWidth = rowNodes.length * NODE_W + Math.max(0, rowNodes.length - 1) * GAP_X;
      const startX = -totalWidth / 2;
      rowNodes.forEach((node, idx) => {
        const x = startX + idx * (NODE_W + GAP_X);
        const y = currentY + r * SUBROW_GAP_Y;
        positioned.set(node.id, { x, y });
        placedX.set(node.id, x + NODE_W / 2);
      });
    }
    currentY += (rowCount - 1) * SUBROW_GAP_Y + TIER_GAP_Y;
  }

  return {
    nodes: nodes.map((n) => ({
      ...n,
      position: positioned.get(n.id) || { x: 0, y: 0 },
    })),
    edges: orientedEdges,
  };
}

function applyDagreLayout(
  nodes: Node<TopoNodeData>[],
  edges: Edge[],
  rankdir: "TB" | "LR"
): Node<TopoNodeData>[] {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir,
    nodesep: rankdir === "TB" ? 45 : 34,
    ranksep: rankdir === "TB" ? 105 : 190,
  });

  nodes.forEach((n) => g.setNode(n.id, { width: 185, height: 60 }));
  edges.forEach((e) => g.setEdge(e.source, e.target));
  dagre.layout(g);

  return nodes.map((n) => {
    const pos = g.node(n.id);
    return { ...n, position: { x: pos.x - 92, y: pos.y - 30 } };
  });
}

function findPathToCore(startId: string, nodes: Node<TopoNodeData>[], edges: Edge[]) {
  const adj = new Map<string, { neighbor: string; edgeId: string }[]>();
  edges.forEach((e) => {
    if (!adj.has(e.source)) adj.set(e.source, []);
    if (!adj.has(e.target)) adj.set(e.target, []);
    adj.get(e.source)!.push({ neighbor: e.target, edgeId: e.id });
    adj.get(e.target)!.push({ neighbor: e.source, edgeId: e.id });
  });

  const isCore = (id: string) => {
    const n = nodes.find((x) => x.id === id);
    const r = (n?.data.role || "").toLowerCase();
    return r.includes("core") || r.includes("router");
  };

  const queue: { id: string; nodePath: string[]; edgePath: string[] }[] = [
    { id: startId, nodePath: [startId], edgePath: [] },
  ];
  const visited = new Set<string>([startId]);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.id !== startId && isCore(curr.id)) {
      return { nodes: new Set(curr.nodePath), edges: new Set(curr.edgePath) };
    }
    for (const { neighbor, edgeId } of adj.get(curr.id) || []) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push({
          id: neighbor,
          nodePath: [...curr.nodePath, neighbor],
          edgePath: [...curr.edgePath, edgeId],
        });
      }
    }
  }

  const directNodes = new Set<string>([startId]);
  const directEdges = new Set<string>();
  for (const { neighbor, edgeId } of adj.get(startId) || []) {
    directNodes.add(neighbor);
    directEdges.add(edgeId);
  }
  return { nodes: directNodes, edges: directEdges };
}

interface MultiSelectDropdownProps {
  label: string;
  options: string[];
  selected: string[];
  onToggle: (val: string) => void;
  onClear: () => void;
}

function MultiSelectDropdown({
  label,
  options,
  selected,
  onToggle,
  onClear,
}: MultiSelectDropdownProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-noc-surface px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-600"
      >
        <span className="max-w-[110px] truncate">
          {selected.length === 0
            ? `All ${label}`
            : selected.length === 1
              ? selected[0]
              : `${selected.length} ${label}`}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full z-30 mt-1.5 w-56 rounded-lg border border-slate-700 bg-slate-950 p-1.5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-2 py-1 text-[11px] text-slate-400">
              <span>Select multiple</span>
              {selected.length > 0 && (
                <button
                  type="button"
                  onClick={onClear}
                  className="text-cyan-400 hover:underline"
                >
                  Clear ({selected.length})
                </button>
              )}
            </div>
            <div className="mt-1 max-h-56 overflow-y-auto space-y-0.5">
              {options.map((opt) => {
                const active = selected.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => onToggle(opt)}
                    className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs transition ${
                      active
                        ? "bg-cyan-500/15 text-cyan-200"
                        : "text-slate-300 hover:bg-slate-800/70"
                    }`}
                  >
                    <span className="truncate">{opt}</span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0 text-cyan-400" />}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function TopologyPage() {
  const [raw, setRaw] = useState<TopoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedSites, setSelectedSites] = useState<string[]>([]);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [viewPreset, setViewPreset] = useState<"backbone" | "all">("backbone");
  const [layoutMode, setLayoutMode] = useState<"pyramid" | "TB" | "LR">("pyramid");
  const [showEdgeLabels, setShowEdgeLabels] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [topBarHidden, setTopBarHidden] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const topoWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await (topoWrapRef.current || document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore fullscreen denial
    }
  };

  const [pinging, setPinging] = useState(false);
  const [livePings, setLivePings] = useState<Record<number, { state: string; rtt: number | null }>>({});

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<TopoNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const [selectedDevice, setSelectedDevice] = useState<TopoNodeData | null>(null);
  const [highlightMode, setHighlightMode] = useState(false);
  const [toolModal, setToolModal] = useState<{ open: boolean; mode: ToolMode }>({
    open: false,
    mode: "ping",
  });

  useEffect(() => {
    const header = document.querySelector("header");
    if (!header) return;
    header.style.display = topBarHidden ? "none" : "";
    return () => {
      header.style.display = "";
    };
  }, [topBarHidden]);

  const loadTopology = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await authFetch("/api/topology");
      const data: TopoResponse = await resp.json();
      setRaw(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTopology();
  }, [loadTopology]);

  const toggleSite = (site: string) => {
    setSelectedSites((prev) =>
      prev.includes(site) ? prev.filter((s) => s !== site) : [...prev, site]
    );
  };

  const toggleRole = (role: string) => {
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  useEffect(() => {
    if (!raw) return;
    const filteredNodes = raw.nodes.filter((n) => {
      if (selectedSites.length > 0 && !selectedSites.includes(n.site)) return false;
      if (selectedRoles.length > 0 && !selectedRoles.includes(n.role)) return false;
      if (viewPreset === "backbone" && selectedRoles.length === 0) {
        const r = (n.role || "").toLowerCase();
        return (
          r.includes("core") ||
          r.includes("distribution") ||
          r.includes("router") ||
          r.includes("firewall") ||
          r.includes("radio") ||
          r.includes("access point") ||
          r.includes("access switch") ||
          r.includes("server") ||
          r.includes("storage") ||
          r.includes("nvr")
        );
      }
      return true;
    });

    const nodeRoleById = new Map(filteredNodes.map((n) => [n.id, n.role || ""]));
    const allowedIds = new Set(filteredNodes.map((n) => n.id));
    const filteredEdges = raw.edges.filter(
      (e) => allowedIds.has(e.source) && allowedIds.has(e.target)
    );

    const rankdir: "TB" | "LR" = layoutMode === "LR" ? "LR" : "TB";
    const rfNodes: Node<TopoNodeData>[] = filteredNodes.map((n) => ({
      id: n.id,
      type: "device",
      position: { x: 0, y: 0 },
      data: {
        ...n,
        rankdir,
        liveState: livePings[n.device_id]?.state,
        liveRttMs: livePings[n.device_id]?.rtt ?? null,
      },
    }));

    const showLbls = showEdgeLabels || filteredNodes.length <= 35;
    const rfEdges: Edge[] = filteredEdges.map((e) => {
      const stroke = edgeStrokeColor(
        nodeRoleById.get(e.source) || "",
        nodeRoleById.get(e.target) || ""
      );
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        type: "smoothstep",
        label: showLbls ? e.label : undefined,
        data: { rawLabel: e.label, baseStroke: stroke },
        style: { stroke, strokeWidth: stroke === "#38bdf8" ? 2.4 : 1.5 },
        labelStyle: { fill: "#cbd5e1", fontSize: 9, fontFamily: "monospace" },
        labelBgStyle: { fill: "#0b1120", fillOpacity: 0.9 },
      };
    });

    if (layoutMode === "pyramid") {
      const pyr = applyPyramidLayout(rfNodes, rfEdges);
      setNodes(pyr.nodes);
      setEdges(pyr.edges);
    } else {
      setNodes(applyDagreLayout(rfNodes, rfEdges, rankdir));
      setEdges(rfEdges);
    }
  }, [raw, selectedSites, selectedRoles, viewPreset, layoutMode, showEdgeLabels, livePings, setNodes, setEdges]);

  const handleLivePingVisible = async () => {
    const ids = nodes.map((n) => n.data.device_id).slice(0, 120);
    if (ids.length === 0) return;
    setPinging(true);
    try {
      const res = await api.runBulkPing(ids, 1, 1);
      const next: Record<number, { state: string; rtt: number | null }> = {};
      for (const r of res.results) {
        next[r.device_id] = { state: r.state, rtt: r.avg_rtt_ms };
      }
      setLivePings(next);
    } finally {
      setPinging(false);
    }
  };

  const displayedGraph = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (q) {
      const matchIds = new Set(
        nodes
          .filter((n) =>
            `${n.data.name} ${n.data.primary_ip4} ${n.data.location} ${n.data.role}`
              .toLowerCase()
              .includes(q)
          )
          .map((n) => n.id)
      );
      return {
        nodes: nodes.map((n) => ({
          ...n,
          data: {
            ...n.data,
            highlighted: matchIds.has(n.id),
            dimmed: matchIds.size > 0 && !matchIds.has(n.id),
          },
        })),
        edges,
      };
    }

    if (!highlightMode || !selectedDevice) {
      return { nodes, edges };
    }
    const path = findPathToCore(String(selectedDevice.device_id), nodes, edges);
    return {
      nodes: nodes.map((n) => ({
        ...n,
        data: {
          ...n.data,
          highlighted: path.nodes.has(n.id),
          dimmed: !path.nodes.has(n.id),
        },
      })),
      edges: edges.map((e) => {
        const onPath = path.edges.has(e.id);
        const rawLabel = (e.data as { rawLabel?: string } | undefined)?.rawLabel;
        return {
          ...e,
          animated: onPath,
          label: onPath ? rawLabel : undefined,
          style: {
            stroke: onPath ? "#22d3ee" : "#1e293b",
            strokeWidth: onPath ? 2.8 : 1,
          },
        };
      }),
    };
  }, [nodes, edges, highlightMode, selectedDevice, searchTerm]);

  return (
    <div
      ref={topoWrapRef}
      className={`flex ${
        isFullscreen
          ? "h-screen bg-noc-bg p-3"
          : topBarHidden
            ? "h-[calc(100vh-1.5rem)]"
            : "h-[calc(100vh-5.5rem)]"
      } flex-col gap-2.5`}
    >
      {/* Toolbar */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-slate-100">
              Interactive Network Topology
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-400">
              {nodes.length} nodes · {edges.length} links · Blue=Trunk · Green=Server · Red=CCTV
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setViewPreset("backbone")}
              className={`rounded-md border px-2.5 py-1.5 font-medium transition ${
                viewPreset === "backbone"
                  ? "border-cyan-500/50 bg-cyan-500/20 text-cyan-200"
                  : "border-slate-700 bg-noc-surface text-slate-300"
              }`}
            >
              Core & Infra
            </button>
            <button
              type="button"
              onClick={() => setViewPreset("all")}
              className={`rounded-md border px-2.5 py-1.5 font-medium transition ${
                viewPreset === "all"
                  ? "border-cyan-500/50 bg-cyan-500/20 text-cyan-200"
                  : "border-slate-700 bg-noc-surface text-slate-300"
              }`}
            >
              All ({raw?.nodes.length ?? 0})
            </button>
            <button
              type="button"
              disabled={pinging || nodes.length === 0}
              onClick={handleLivePingVisible}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <Activity className={`h-3.5 w-3.5 ${pinging ? "animate-pulse" : ""}`} />
              {pinging ? "Pinging..." : "Live Ping"}
            </button>
          </div>
        </div>

        {/* Filter & Controls Row */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Find switch, IP, room..."
              className="noc-input w-full !pl-8 py-1 text-xs"
            />
          </div>

          <MultiSelectDropdown
            label="Sites"
            options={raw?.filters.sites || []}
            selected={selectedSites}
            onToggle={toggleSite}
            onClear={() => setSelectedSites([])}
          />

          <MultiSelectDropdown
            label="Roles"
            options={raw?.filters.roles || []}
            selected={selectedRoles}
            onToggle={toggleRole}
            onClear={() => setSelectedRoles([])}
          />

          <button
            type="button"
            onClick={() =>
              setLayoutMode((m) => (m === "pyramid" ? "TB" : m === "TB" ? "LR" : "pyramid"))
            }
            className="rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 font-mono text-cyan-200 hover:bg-cyan-500/20"
          >
            Layout: {layoutMode === "pyramid" ? "Pyramid" : layoutMode === "TB" ? "Tree TB" : "Left→Right"}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-noc-surface px-2.5 py-1.5 text-slate-200 hover:border-cyan-500/40"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {isFullscreen ? "Exit Full" : "Fullscreen"}
          </button>

          <button
            type="button"
            onClick={() => setShowEdgeLabels((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 ${
              showEdgeLabels
                ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-200"
                : "border-slate-700 bg-noc-surface text-slate-300"
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            Ports
          </button>

          <button
            type="button"
            onClick={() => setTopBarHidden((h) => !h)}
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium transition ${
              topBarHidden
                ? "border-amber-500/50 bg-amber-500/20 text-amber-200"
                : "border-slate-700 bg-noc-surface text-slate-300 hover:border-slate-600"
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" />
            {topBarHidden ? "Show Bar" : "Expand"}
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedSites([]);
              setSelectedRoles([]);
              setSearchTerm("");
              setLivePings({});
              setHighlightMode(false);
              setSelectedDevice(null);
              loadTopology();
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-noc-surface px-2.5 py-1.5 text-slate-300 hover:border-slate-600"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Reset
          </button>
        </div>
      </div>

      {/* Map Canvas + Responsive Floating Device Menu */}
      <div className="relative flex-1 overflow-hidden rounded-lg border border-slate-800 bg-[#070b13]">
        <ReactFlow
          nodes={displayedGraph.nodes}
          edges={displayedGraph.edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          onNodeClick={(_, node) => {
            setSelectedDevice(node.data);
          }}
          onPaneClick={() => {
            setSelectedDevice(null);
            setHighlightMode(false);
          }}
          fitView
          minZoom={0.08}
          maxZoom={2.2}
          colorMode="dark"
        >
          <Background color="#1e293b" gap={20} />
          <Controls className="!bg-slate-900 !border-slate-700" />
          <MiniMap
            nodeColor="#22d3ee"
            maskColor="rgba(7, 11, 19, 0.75)"
            className="hidden sm:block !bg-slate-950 !border !border-slate-800"
          />
        </ReactFlow>

        {/* Responsive Device Action Sheet (Bottom sheet on phones, floating right card on desktop) */}
        {selectedDevice && (
          <div className="absolute inset-x-2 bottom-2 z-20 max-h-[65%] overflow-y-auto rounded-lg border border-slate-700 bg-noc-surface/95 p-3.5 sm:p-4 shadow-2xl backdrop-blur sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-4 sm:w-72">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="min-w-0">
                <div className="truncate font-mono text-sm font-semibold text-cyan-300">
                  {selectedDevice.name}
                </div>
                <div className="text-[11px] text-slate-400">{selectedDevice.role || "Device"}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedDevice(null);
                  setHighlightMode(false);
                }}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-2.5 space-y-1 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Primary IP</dt>
                <dd className="font-mono text-cyan-200">{selectedDevice.primary_ip4 || "—"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Site / Loc</dt>
                <dd className="truncate text-right text-slate-200">
                  {[selectedDevice.site, selectedDevice.location].filter(Boolean).join(" / ") || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Model</dt>
                <dd className="truncate text-slate-300">{selectedDevice.model || "—"}</dd>
              </div>
            </dl>

            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={() => setHighlightMode((v) => !v)}
                className={`flex w-full items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  highlightMode
                    ? "border-cyan-400 bg-cyan-500/25 text-cyan-200"
                    : "border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20"
                }`}
              >
                <GitBranch className="h-3.5 w-3.5" />
                {highlightMode ? "Clear Path Highlight" : "Highlight Path to Core"}
              </button>

              {selectedDevice.primary_ip4 && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setToolModal({ open: true, mode: "ping" })}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    Ping
                  </button>
                  <button
                    type="button"
                    onClick={() => setToolModal({ open: true, mode: "traceroute" })}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
                  >
                    <Route className="h-3.5 w-3.5" />
                    Trace
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <Link
                  to={`/devices/${selectedDevice.device_id}`}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Inspect
                </Link>
                <Link
                  to={`/labels?mode=devices&device=${selectedDevice.device_id}`}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-teal-500/40 bg-teal-500/15 px-2.5 py-1.5 text-xs font-medium text-teal-200 hover:bg-teal-500/25"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  QR Label
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>

      {selectedDevice?.primary_ip4 && (
        <NetworkToolsModal
          isOpen={toolModal.open}
          mode={toolModal.mode}
          target={selectedDevice.primary_ip4}
          deviceName={selectedDevice.name}
          onClose={() => setToolModal((prev) => ({ ...prev, open: false }))}
        />
      )}
    </div>
  );
}
