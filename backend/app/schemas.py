from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class VlanRef(BaseModel):
    id: int
    vid: int
    name: str


class SyncLogOut(BaseModel):
    id: int
    status: str
    trigger_type: str
    started_at: datetime
    finished_at: datetime | None = None
    duration_ms: int | None = None
    counts: dict[str, int] = Field(default_factory=dict)
    error_message: str = ""
    netbox_url: str = ""


class SyncStatusOut(BaseModel):
    is_syncing: bool
    netbox_configured: bool
    netbox_url: str
    last_success_at: datetime | None = None
    last_attempt: SyncLogOut | None = None
    cached_counts: dict[str, int] = Field(default_factory=dict)


class NetBoxTestOut(BaseModel):
    reachable: bool
    netbox_url: str
    netbox_version: str | None = None
    python_version: str | None = None
    latency_ms: int | None = None
    error: str | None = None


class BreakdownItem(BaseModel):
    label: str
    count: int
    color: str | None = None


class OverviewOut(BaseModel):
    kpis: dict[str, int]
    sites_breakdown: list[BreakdownItem]
    roles_breakdown: list[BreakdownItem]
    status_breakdown: list[BreakdownItem]
    sync_status: SyncStatusOut
    recent_devices: list[dict[str, Any]]


class SearchHit(BaseModel):
    category: str  # device | interface | ip_address | vlan | site | location | role
    id: int
    title: str
    subtitle: str = ""
    badge: str = ""
    status: str = ""
    device_id: int | None = None
    meta: dict[str, Any] = Field(default_factory=dict)


class SearchResponse(BaseModel):
    query: str
    total: int
    results: list[SearchHit]


class InterfaceOut(BaseModel):
    id: int
    name: str
    label: str = ""
    type_value: str = ""
    type_label: str = ""
    enabled: bool = True
    mgmt_only: bool = False
    speed: int | None = None
    duplex: str = ""
    mtu: int | None = None
    mac_address: str = ""
    description: str = ""
    mode: str = ""
    untagged_vlan: VlanRef | None = None
    tagged_vlans: list[VlanRef] = Field(default_factory=list)
    ip_addresses: list[str] = Field(default_factory=list)
    cable_id: int | None = None
    cable_label: str = ""
    cable_status: str = ""
    cable_type: str = ""
    connected_device_id: int | None = None
    connected_device_name: str = ""
    connected_interface_name: str = ""
    is_uplink: bool = False


class NeighborOut(BaseModel):
    device_id: int | None = None
    device_name: str
    device_role: str = ""
    device_ip: str = ""
    local_interface: str
    remote_interface: str
    cable_id: int
    cable_label: str = ""
    cable_status: str = ""


class DeviceSummaryOut(BaseModel):
    id: int
    name: str
    status: str
    site_id: int | None = None
    site_name: str = ""
    location_name: str = ""
    rack_name: str = ""
    role_id: int | None = None
    role_name: str = ""
    role_slug: str = ""
    role_color: str = "64748b"
    manufacturer_name: str = ""
    device_type_model: str = ""
    primary_ip4: str = ""
    serial: str = ""
    asset_tag: str = ""
    is_switch: bool = False
    interface_count: int = 0
    connected_interface_count: int = 0


class DeviceDetailOut(DeviceSummaryOut):
    rack_position: str = ""
    platform_name: str = ""
    primary_ip6: str = ""
    description: str = ""
    comments: str = ""
    tags: list[str] = Field(default_factory=list)
    netbox_url: str = ""
    pacer_notes: str = ""
    pacer_tags: list[str] = Field(default_factory=list)
    vlans: list[VlanRef] = Field(default_factory=list)
    neighbors: list[NeighborOut] = Field(default_factory=list)
    interfaces: list[InterfaceOut] = Field(default_factory=list)


class DeviceMetadataUpdate(BaseModel):
    notes: str = ""
    custom_tags: list[str] = Field(default_factory=list)


class PathNode(BaseModel):
    device_id: int | None = None
    name: str
    role_name: str = ""
    role_slug: str = ""
    tier: str = "endpoint"  # core | distribution | access | endpoint | unknown
    primary_ip4: str = ""
    site_name: str = ""
    device_type_model: str = ""
    status: str = ""


class PathSegment(BaseModel):
    hop_index: int
    status: str  # confirmed | missing | undocumented
    from_node: PathNode
    to_node: PathNode | None = None
    from_interface: str = ""
    to_interface: str = ""
    cable_id: int | None = None
    cable_label: str = ""
    cable_type: str = ""
    cable_status: str = ""
    vlans: list[str] = Field(default_factory=list)
    note: str = ""


class PathTraceOut(BaseModel):
    source_device: PathNode
    target_device: PathNode | None = None
    reached_core: bool
    complete: bool
    total_hops: int
    summary: str
    segments: list[PathSegment]
