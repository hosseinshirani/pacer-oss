from collections import defaultdict, deque
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import Cable, Device, Interface
from app.schemas import PathNode, PathSegment, PathTraceOut
from app.services.standards import is_100m_phone_model


def classify_tier(device: Device, settings: Settings) -> str:
    """
    Classify a device into a network hierarchy tier using its NetBox role & name:
    core -> distribution -> access -> passthrough (IPP / Patch Panel) -> endpoint.
    """
    role_text = f"{device.role_slug} {device.role_name}".lower()
    name_text = device.name.lower()

    if any(k in role_text or k in name_text for k in settings.core_keywords):
        return "core"
    if any(k in role_text for k in ("distribution", "aggregation", "dist", "agg")):
        return "distribution"
    if any(k in role_text for k in settings.switch_keywords):
        return "access"
    return "endpoint"


def is_passthrough_capable(device: Device) -> bool:
    """
    IP Phones (NET + PC ports) and Patch Panels act as Layer-1/Layer-2 passthrough hops
    in daisy-chained desk topologies (e.g. Switch -> IPP -> PC or Switch -> IPP -> IPP -> PC).
    """
    r = f"{device.role_slug} {device.role_name}".lower()
    return any(k in r for k in ("ipp", "phone", "voip", "patch-panel", "patch panel"))


def tier_rank(tier: str, passthrough: bool = False) -> int:
    """Lower rank = closer to core."""
    if tier == "core":
        return 0
    if tier == "distribution":
        return 1
    if tier == "access":
        return 2
    if passthrough:
        return 3
    if tier == "endpoint":
        return 4
    return 5


def is_switch_device(device: Device, settings: Settings) -> bool:
    return classify_tier(device, settings) in ("core", "distribution", "access")


def _to_path_node(device: Device, settings: Settings) -> PathNode:
    return PathNode(
        device_id=device.id,
        name=device.name,
        role_name=device.role_name,
        role_slug=device.role_slug,
        tier=classify_tier(device, settings),
        primary_ip4=device.primary_ip4,
        site_name=device.site_name,
        device_type_model=device.device_type_model,
        status=device.status,
    )


@dataclass
class _Edge:
    neighbor_id: int
    cable_id: int
    cable_label: str
    cable_type: str
    cable_status: str
    local_interface: str
    remote_interface: str
    local_interface_id: int | None
    remote_interface_id: int | None


def _collect_vlans(iface: Interface | None) -> list[str]:
    if not iface:
        return []
    vlans: list[str] = []
    if iface.untagged_vlan_vid is not None:
        vlans.append(f"VLAN {iface.untagged_vlan_vid} ({iface.untagged_vlan_name or 'untagged'})")
    for tv in iface.tagged_vlans or []:
        if isinstance(tv, dict) and tv.get("vid") is not None:
            vlans.append(f"VLAN {tv['vid']} (tagged)")
    return vlans


def _detect_segment_bottleneck(
    u_dev: Device,
    v_dev: Device,
    u_iface: Interface | None,
    v_iface: Interface | None,
) -> str:
    reasons: list[str] = []
    for dev in (u_dev, v_dev):
        if "ipp" in f"{dev.role_slug} {dev.role_name}".lower() and is_100m_phone_model(dev.device_type_model):
            reasons.append(f"100 Mbps Fast Ethernet limit on {dev.name} ({dev.device_type_model})")
    for dev, inf in ((u_dev, u_iface), (v_dev, v_iface)):
        if inf and inf.speed and 0 < inf.speed <= 100_000:
            reasons.append(f"{dev.name}:{inf.name} negotiated/configured at {inf.speed // 1000} Mbps")
        elif inf and "100base" in (inf.type_value or "").lower():
            reasons.append(f"{dev.name}:{inf.name} is 100BASE-TX")
    return " · ".join(dict.fromkeys(reasons))


def trace_path(
    db: Session,
    settings: Settings,
    source_device_id: int,
    target_device_id: int | None = None,
) -> PathTraceOut | None:
    devices = {d.id: d for d in db.scalars(select(Device)).all()}
    source = devices.get(source_device_id)
    if source is None:
        return None

    target = devices.get(target_device_id) if target_device_id is not None else None
    interfaces_by_id = {i.id: i for i in db.scalars(select(Interface)).all()}
    cables = db.scalars(select(Cable)).all()

    # Build undirected device adjacency graph from NetBox cables
    adj: dict[int, list[_Edge]] = defaultdict(list)
    for c in cables:
        if c.a_device_id and c.b_device_id and c.a_device_id != c.b_device_id:
            adj[c.a_device_id].append(
                _Edge(
                    neighbor_id=c.b_device_id,
                    cable_id=c.id,
                    cable_label=c.label,
                    cable_type=c.type,
                    cable_status=c.status,
                    local_interface=c.a_termination_name,
                    remote_interface=c.b_termination_name,
                    local_interface_id=c.a_object_id if c.a_object_type == "dcim.interface" else None,
                    remote_interface_id=c.b_object_id if c.b_object_type == "dcim.interface" else None,
                )
            )
            adj[c.b_device_id].append(
                _Edge(
                    neighbor_id=c.a_device_id,
                    cable_id=c.id,
                    cable_label=c.label,
                    cable_type=c.type,
                    cable_status=c.status,
                    local_interface=c.b_termination_name,
                    remote_interface=c.a_termination_name,
                    local_interface_id=c.b_object_id if c.b_object_type == "dcim.interface" else None,
                    remote_interface_id=c.a_object_id if c.a_object_type == "dcim.interface" else None,
                )
            )

    source_node = _to_path_node(source, settings)
    target_node = _to_path_node(target, settings) if target else None

    def build_segments(end_id: int, parent: dict[int, tuple[int, _Edge]]) -> tuple[list[PathSegment], list[str]]:
        chain: list[tuple[int, int, _Edge]] = []
        curr = end_id
        while curr in parent:
            prev_id, edge = parent[curr]
            chain.append((prev_id, curr, edge))
            curr = prev_id
        chain.reverse()

        segments: list[PathSegment] = []
        bottlenecks: list[str] = []
        for idx, (u_id, v_id, edge) in enumerate(chain, start=1):
            u_dev = devices[u_id]
            v_dev = devices[v_id]
            u_iface = interfaces_by_id.get(edge.local_interface_id) if edge.local_interface_id else None
            v_iface = interfaces_by_id.get(edge.remote_interface_id) if edge.remote_interface_id else None
            vlans = sorted(set(_collect_vlans(u_iface) + _collect_vlans(v_iface)))
            bneck = _detect_segment_bottleneck(u_dev, v_dev, u_iface, v_iface)
            note = "Confirmed via NetBox cable record"
            if bneck:
                bottlenecks.append(bneck)
                note = f"⚠ 1G Bottleneck: {bneck}"
            segments.append(
                PathSegment(
                    hop_index=idx,
                    status="confirmed",
                    from_node=_to_path_node(u_dev, settings),
                    to_node=_to_path_node(v_dev, settings),
                    from_interface=edge.local_interface or "unknown",
                    to_interface=edge.remote_interface or "unknown",
                    cable_id=edge.cable_id,
                    cable_label=edge.cable_label,
                    cable_type=edge.cable_type,
                    cable_status=edge.cable_status,
                    vlans=vlans,
                    note=note,
                )
            )
        return segments, bottlenecks

    # Case 1: Explicit target device requested -> BFS shortest path
    if target is not None:
        if target.id == source.id:
            return PathTraceOut(
                source_device=source_node,
                target_device=target_node,
                reached_core=source_node.tier == "core",
                complete=True,
                total_hops=0,
                summary="Source and target are the same device.",
                segments=[],
            )

        visited = {source.id}
        parent: dict[int, tuple[int, _Edge]] = {}
        queue: deque[int] = deque([source.id])
        found = False

        while queue:
            curr = queue.popleft()
            if curr == target.id:
                found = True
                break
            for edge in adj.get(curr, []):
                if edge.neighbor_id not in visited and edge.neighbor_id in devices:
                    visited.add(edge.neighbor_id)
                    parent[edge.neighbor_id] = (curr, edge)
                    queue.append(edge.neighbor_id)

        if found:
            segs, bnecks = build_segments(target.id, parent)
            b_suffix = " (⚠ 100 Mbps bottleneck detected along path!)" if bnecks else ""
            return PathTraceOut(
                source_device=source_node,
                target_device=target_node,
                reached_core=target_node.tier == "core",
                complete=True,
                total_hops=len(segs),
                summary=f"Confirmed {len(segs)}-hop path from {source.name} to {target.name}.{b_suffix}",
                segments=segs,
            )

        best_id = source.id
        best_rank = tier_rank(source_node.tier, is_passthrough_capable(source))
        for node_id in visited:
            nd = devices[node_id]
            r = tier_rank(classify_tier(nd, settings), is_passthrough_capable(nd))
            if r < best_rank:
                best_rank = r
                best_id = node_id

        segs, _ = build_segments(best_id, parent) if best_id != source.id else ([], [])
        last_node = _to_path_node(devices[best_id], settings)
        segs.append(
            PathSegment(
                hop_index=len(segs) + 1,
                status="missing",
                from_node=last_node,
                to_node=target_node,
                note=(
                    f"No documented NetBox cable path connects {last_node.name} to {target.name}. "
                    "Add the missing intermediate cable(s) in NetBox to complete this trace."
                ),
            )
        )
        return PathTraceOut(
            source_device=source_node,
            target_device=target_node,
            reached_core=False,
            complete=False,
            total_hops=len(segs),
            summary=f"Incomplete trace: cable documentation breaks after {last_node.name} before reaching {target.name}.",
            segments=segs,
        )

    # Case 2: Auto-trace upstream toward Core switch (supports multi-hop Switch -> IPP -> IPP -> PC!)
    if source_node.tier == "core":
        return PathTraceOut(
            source_device=source_node,
            target_device=source_node,
            reached_core=True,
            complete=True,
            total_hops=0,
            summary=f"{source.name} is already classified as a Core device.",
            segments=[],
        )

    visited = {source.id}
    parent_map: dict[int, tuple[int, _Edge]] = {}
    queue = deque([source.id])
    core_found_id: int | None = None
    best_upstream_id: int = source.id
    best_upstream_rank: int = tier_rank(source_node.tier, is_passthrough_capable(source))
    best_depth: int = 0
    depths: dict[int, int] = {source.id: 0}

    while queue:
        curr = queue.popleft()
        curr_dev = devices[curr]
        curr_tier = classify_tier(curr_dev, settings)

        if curr != source.id and curr_tier == "core":
            core_found_id = curr
            break

        neighbors = sorted(
            [e for e in adj.get(curr, []) if e.neighbor_id in devices],
            key=lambda e: tier_rank(
                classify_tier(devices[e.neighbor_id], settings),
                is_passthrough_capable(devices[e.neighbor_id]),
            ),
        )
        for edge in neighbors:
            nid = edge.neighbor_id
            if nid in visited:
                continue
            ndev = devices[nid]
            ntier = classify_tier(ndev, settings)
            npassthrough = is_passthrough_capable(ndev)

            # Allow traversing switches AND passthrough devices (IP Phones / Patch Panels),
            # while avoiding dead-end leaf endpoints (like a PC hanging off an IPP's PC port when tracing upstream from the IPP)
            if curr != source.id and ntier == "endpoint" and not npassthrough:
                continue

            visited.add(nid)
            parent_map[nid] = (curr, edge)
            depths[nid] = depths[curr] + 1
            nrank = tier_rank(ntier, npassthrough)

            if nrank < best_upstream_rank or (nrank == best_upstream_rank and depths[nid] > best_depth and nrank <= 3):
                best_upstream_rank = nrank
                best_upstream_id = nid
                best_depth = depths[nid]

            queue.append(nid)

    if core_found_id is not None:
        segs, bnecks = build_segments(core_found_id, parent_map)
        core_node = _to_path_node(devices[core_found_id], settings)
        b_suffix = f" ⚠ 100 Mbps Bottleneck ({bnecks[0]})" if bnecks else ""
        return PathTraceOut(
            source_device=source_node,
            target_device=core_node,
            reached_core=True,
            complete=True,
            total_hops=len(segs),
            summary=f"Confirmed {len(segs)}-hop upstream path from {source.name} to Core ({core_node.name}).{b_suffix}",
            segments=segs,
        )

    segs, _ = build_segments(best_upstream_id, parent_map) if best_upstream_id != source.id else ([], [])
    last_dev = devices[best_upstream_id]
    last_node = _to_path_node(last_dev, settings)

    if best_upstream_id == source.id:
        gap_note = (
            f"{source.name} has no documented NetBox cables linking it to an upstream switch. "
            "Document its patch/switch port cable in NetBox to trace upstream."
        )
        summary = f"Undocumented access link: {source.name} has no cabled upstream neighbors in NetBox."
    else:
        gap_note = (
            f"Trace reached {last_node.name} ({last_node.role_name or last_node.tier}), "
            "but no documented uplink cable connects it to a Core switch in NetBox."
        )
        summary = (
            f"Partial trace ({len(segs)} confirmed hop{'s' if len(segs) != 1 else ''}): "
            f"upstream cable missing beyond {last_node.name}."
        )

    segs.append(
        PathSegment(
            hop_index=len(segs) + 1,
            status="undocumented",
            from_node=last_node,
            to_node=None,
            note=gap_note,
        )
    )

    return PathTraceOut(
        source_device=source_node,
        target_device=None,
        reached_core=False,
        complete=False,
        total_hops=len(segs),
        summary=summary,
        segments=segs,
    )
