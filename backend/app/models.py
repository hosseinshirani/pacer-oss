from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    Integer,
    JSON,
    String,
    Text,
    Index,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Site(Base):
    __tablename__ = "sites"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)  # NetBox ID
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    slug: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(50), default="active")
    facility: Mapped[str] = mapped_column(String(100), default="")
    physical_address: Mapped[str] = mapped_column(Text, default="")
    description: Mapped[str] = mapped_column(Text, default="")
    netbox_url: Mapped[str] = mapped_column(String(500), default="")
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Location(Base):
    __tablename__ = "locations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    slug: Mapped[str] = mapped_column(String(200), nullable=False)
    site_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    parent_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(50), default="active")
    description: Mapped[str] = mapped_column(Text, default="")
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Rack(Base):
    __tablename__ = "racks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    site_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    location_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(50), default="active")
    u_height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    description: Mapped[str] = mapped_column(Text, default="")
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Manufacturer(Base):
    __tablename__ = "manufacturers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    slug: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class DeviceRole(Base):
    __tablename__ = "device_roles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    slug: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    color: Mapped[str] = mapped_column(String(20), default="64748b")
    description: Mapped[str] = mapped_column(Text, default="")
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class DeviceType(Base):
    __tablename__ = "device_types"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    model: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    slug: Mapped[str] = mapped_column(String(200), nullable=False)
    manufacturer_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    manufacturer_name: Mapped[str] = mapped_column(String(200), default="")
    part_number: Mapped[str] = mapped_column(String(100), default="")
    u_height: Mapped[float | None] = mapped_column(Integer, nullable=True)
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Vlan(Base):
    __tablename__ = "vlans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vid: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    site_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    site_name: Mapped[str] = mapped_column(String(200), default="")
    group_name: Mapped[str] = mapped_column(String(200), default="")
    status: Mapped[str] = mapped_column(String(50), default="active")
    role_name: Mapped[str] = mapped_column(String(200), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Device(Base):
    __tablename__ = "devices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(50), default="active", index=True)
    site_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    location_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    rack_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    rack_position: Mapped[str] = mapped_column(String(30), default="")
    role_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    device_type_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    manufacturer_name: Mapped[str] = mapped_column(String(200), default="")
    device_type_model: Mapped[str] = mapped_column(String(200), default="")
    role_name: Mapped[str] = mapped_column(String(200), default="")
    role_slug: Mapped[str] = mapped_column(String(200), default="")
    role_color: Mapped[str] = mapped_column(String(20), default="64748b")
    site_name: Mapped[str] = mapped_column(String(200), default="")
    location_name: Mapped[str] = mapped_column(String(200), default="")
    rack_name: Mapped[str] = mapped_column(String(200), default="")
    platform_name: Mapped[str] = mapped_column(String(200), default="")
    serial: Mapped[str] = mapped_column(String(200), default="", index=True)
    asset_tag: Mapped[str] = mapped_column(String(200), default="", index=True)
    primary_ip4: Mapped[str] = mapped_column(String(64), default="", index=True)
    primary_ip6: Mapped[str] = mapped_column(String(128), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    comments: Mapped[str] = mapped_column(Text, default="")
    tags: Mapped[list] = mapped_column(JSON, default=list)
    netbox_url: Mapped[str] = mapped_column(String(500), default="")
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Interface(Base):
    __tablename__ = "interfaces"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    device_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    device_name: Mapped[str] = mapped_column(String(255), default="")
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(200), default="")
    type_value: Mapped[str] = mapped_column(String(100), default="")
    type_label: Mapped[str] = mapped_column(String(150), default="")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    mgmt_only: Mapped[bool] = mapped_column(Boolean, default=False)
    speed: Mapped[int | None] = mapped_column(Integer, nullable=True)  # kbps in NetBox
    duplex: Mapped[str] = mapped_column(String(30), default="")
    mtu: Mapped[int | None] = mapped_column(Integer, nullable=True)
    mac_address: Mapped[str] = mapped_column(String(64), default="", index=True)
    description: Mapped[str] = mapped_column(Text, default="")
    mode: Mapped[str] = mapped_column(String(50), default="")  # access, tagged, tagged-all
    untagged_vlan_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    untagged_vlan_vid: Mapped[int | None] = mapped_column(Integer, nullable=True)
    untagged_vlan_name: Mapped[str] = mapped_column(String(200), default="")
    tagged_vlans: Mapped[list] = mapped_column(JSON, default=list)  # [{id, vid, name}]
    cable_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    link_peers: Mapped[list] = mapped_column(JSON, default=list)
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (
        Index("ix_interfaces_device_name", "device_id", "name"),
    )


class IpAddress(Base):
    __tablename__ = "ip_addresses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    address: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(50), default="active")
    dns_name: Mapped[str] = mapped_column(String(255), default="", index=True)
    description: Mapped[str] = mapped_column(Text, default="")
    vrf_name: Mapped[str] = mapped_column(String(200), default="")
    assigned_object_type: Mapped[str] = mapped_column(String(100), default="")
    assigned_object_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    device_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    device_name: Mapped[str] = mapped_column(String(255), default="")
    interface_name: Mapped[str] = mapped_column(String(200), default="")
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Cable(Base):
    __tablename__ = "cables"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    label: Mapped[str] = mapped_column(String(200), default="")
    type: Mapped[str] = mapped_column(String(100), default="")
    status: Mapped[str] = mapped_column(String(50), default="connected")
    color: Mapped[str] = mapped_column(String(20), default="")
    length: Mapped[str] = mapped_column(String(50), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    # Flattened primary A & B termination info for fast graph traversal + full raw lists
    a_object_type: Mapped[str] = mapped_column(String(100), default="")
    a_object_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    a_device_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    a_device_name: Mapped[str] = mapped_column(String(255), default="")
    a_termination_name: Mapped[str] = mapped_column(String(200), default="")
    b_object_type: Mapped[str] = mapped_column(String(100), default="")
    b_object_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    b_device_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    b_device_name: Mapped[str] = mapped_column(String(255), default="")
    b_termination_name: Mapped[str] = mapped_column(String(200), default="")
    a_terminations: Mapped[list] = mapped_column(JSON, default=list)
    b_terminations: Mapped[list] = mapped_column(JSON, default=list)
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class DeviceNote(Base):
    """Pacer-only metadata preserved across NetBox syncs."""
    __tablename__ = "device_notes"

    device_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    custom_tags: Mapped[list] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class SavedView(Base):
    """Shared team filter templates preserved across NetBox syncs."""
    __tablename__ = "saved_views"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    page: Mapped[str] = mapped_column(String(64), default="devices", index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    comment: Mapped[str] = mapped_column(Text, default="")
    filters: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FloorPlan(Base):
    """Uploaded or blueprint floor plan maps preserved across NetBox syncs."""
    __tablename__ = "floor_plans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    site_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    site_name: Mapped[str] = mapped_column(String(200), default="")
    building: Mapped[str] = mapped_column(String(150), default="")
    floor_label: Mapped[str] = mapped_column(String(100), default="")
    image_data: Mapped[str] = mapped_column(Text, default="")
    description: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class FloorPlanZone(Base):
    """Named physical room/shed/aisle zone drawn on a floor plan."""
    __tablename__ = "floor_plan_zones"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    floorplan_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    location_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    label: Mapped[str] = mapped_column(String(150), nullable=False)
    area_code: Mapped[str] = mapped_column(String(16), default="")
    x_pct: Mapped[float] = mapped_column(Float, default=5.0)
    y_pct: Mapped[float] = mapped_column(Float, default=5.0)
    w_pct: Mapped[float] = mapped_column(Float, default=20.0)
    h_pct: Mapped[float] = mapped_column(Float, default=20.0)
    color: Mapped[str] = mapped_column(String(24), default="#06b6d4")


class FloorPlanPin(Base):
    """NetBox device positioned on a floor plan."""
    __tablename__ = "floor_plan_pins"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    floorplan_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    device_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    x_pct: Mapped[float] = mapped_column(Float, default=50.0)
    y_pct: Mapped[float] = mapped_column(Float, default=50.0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    __table_args__ = (
        Index("ix_fp_pins_fp_dev", "floorplan_id", "device_id", unique=True),
    )


class PacerUser(Base):
    """Multi-user accounts with granular permissions & TV Kiosk board locking."""
    __tablename__ = "pacer_users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String(150), default="")
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), default="viewer", index=True)  # admin | operator | viewer | tv_kiosk
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    permissions: Mapped[list] = mapped_column(JSON, default=list)
    allowed_tv_boards: Mapped[list] = mapped_column(JSON, default=list)  # empty = all boards (when permitted); list of board IDs = strictly locked
    default_route: Mapped[str] = mapped_column(String(200), default="/")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class MonitoringBoard(Base):
    """Customizable TV / Wallboard Monitoring Studio definitions (e.g. 100-inch Samsung Lobby TV)."""
    __tablename__ = "monitoring_boards"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    resolution_preset: Mapped[str] = mapped_column(String(40), default="4k_100in")
    width_px: Mapped[int] = mapped_column(Integer, default=3840)
    height_px: Mapped[int] = mapped_column(Integer, default=2160)
    ui_scale: Mapped[float] = mapped_column(Float, default=1.15)
    refresh_seconds: Mapped[int] = mapped_column(Integer, default=30)
    theme: Mapped[str] = mapped_column(String(32), default="noc_dark")  # noc_dark | oled_black | high_contrast
    header_title: Mapped[str] = mapped_column(String(200), default="PACER NOC — LIVE NETWORK & INFRASTRUCTURE MONITOR")
    show_clock: Mapped[bool] = mapped_column(Boolean, default=True)
    carousel_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    carousel_seconds: Mapped[int] = mapped_column(Integer, default=20)
    widgets: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class SyncLog(Base):
    __tablename__ = "sync_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    status: Mapped[str] = mapped_column(String(30), nullable=False, index=True)  # running|success|failed
    trigger_type: Mapped[str] = mapped_column(String(30), default="manual")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    counts: Mapped[dict] = mapped_column(JSON, default=dict)
    error_message: Mapped[str] = mapped_column(Text, default="")
    netbox_url: Mapped[str] = mapped_column(String(500), default="")
