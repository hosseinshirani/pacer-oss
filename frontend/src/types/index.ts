export interface VlanRef {
  id: number;
  vid: number;
  name: string;
}

export interface PacerUser {
  id: number;
  username: string;
  display_name: string;
  role: "admin" | "operator" | "viewer" | "tv_kiosk" | string;
  is_active: boolean;
  permissions: string[];
  allowed_tv_boards: number[];
  default_route: string;
  created_at?: string;
  last_login_at?: string | null;
}

export interface AuthConfig {
  auth_enabled: boolean;
  public_url: string;
  write_token_configured: boolean;
  zabbix_configured?: boolean;
  all_permissions?: string[];
  role_presets?: Record<string, string[]>;
}

export interface AuthLoginResponse {
  token: string;
  username: string;
  expires_at: number;
  user?: PacerUser;
}

export interface AuthMeResponse {
  authenticated: boolean;
  username: string;
  expires_at?: number;
  auth_enabled: boolean;
  user?: PacerUser | null;
}

export interface UsersListResponse {
  users: PacerUser[];
  all_permissions: string[];
  role_presets: Record<string, string[]>;
}

export interface ZabbixTestResult {
  reachable: boolean;
  url: string;
  version?: string;
  host_count?: number;
  problem_count?: number;
  latency_ms?: number;
  error?: string;
}

export interface ZabbixHost {
  hostid: string;
  name: string;
  ip: string;
  state: "up" | "down" | "unknown";
  category?: string;
  groups: string[];
  problem_count?: number;
  max_severity?: number;
  ping_ms: number | null;
  loss_pct: number | null;
  cpu_pct: number | null;
  mem_pct: number | null;
  uptime_sec: number | null;
  net_in_mbps: number | null;
  net_out_mbps: number | null;
  error: string;
}

export interface ZabbixCategoryStat {
  id: string;
  label: string;
  total: number;
  up: number;
  down: number;
  unknown: number;
  problems: number;
}

export interface ZabbixIncident {
  eventid: string;
  hostid: string;
  host_name: string;
  name: string;
  severity: number;
  severity_label: string;
  status: "problem" | "resolved";
  acknowledged: boolean;
  clock: number;
  resolved_clock: number | null;
  duration_sec: number;
  age_sec: number;
}

export interface ZabbixProblem {
  eventid: string;
  hostid: string;
  host_name: string;
  name: string;
  severity: number;
  severity_label: string;
  acknowledged: boolean;
  clock: number;
  age_sec: number;
}

export interface ZabbixSnapshot {
  connected: boolean;
  url: string;
  error?: string;
  fetched_at?: number;
  summary: {
    total_hosts: number;
    hosts_up: number;
    hosts_down: number;
    hosts_unknown: number;
    health_pct: number;
    active_problems: number;
    critical_problems: number;
    severity_counts: Record<string, number>;
  };
  categories?: ZabbixCategoryStat[];
  groups: Array<{ groupid: string; name: string }>;
  hosts: ZabbixHost[];
  problems: ZabbixProblem[];
  incidents?: ZabbixIncident[];
}

export interface ZabbixItem {
  itemid: string;
  hostid: string;
  host_name: string;
  name: string;
  key: string;
  lastvalue: string;
  units: string;
  lastclock: number;
}

export interface MonitoringWidget {
  id: string;
  type:
    | "kpi_banner"
    | "zabbix_category_cards"
    | "live_trend_charts"
    | "severity_health_charts"
    | "zabbix_problems"
    | "zabbix_incident_log"
    | "zabbix_host_matrix"
    | "zabbix_top_metrics"
    | "zabbix_custom_metric"
    | "pacer_ping_watch"
    | "floorplan_live"
    | "site_breakdown"
    | string;
  title: string;
  col_span: number;
  config: Record<string, unknown>;
}

export interface MonitoringBoard {
  id: number;
  name: string;
  description: string;
  resolution_preset: string;
  width_px: number;
  height_px: number;
  ui_scale: number;
  refresh_seconds: number;
  theme: "noc_dark" | "oled_black" | "high_contrast" | string;
  header_title: string;
  show_clock: boolean;
  carousel_enabled: boolean;
  carousel_seconds: number;
  widgets: MonitoringWidget[];
  created_at?: string;
  updated_at?: string;
}

export interface MonitoringBoardsResponse {
  boards: MonitoringBoard[];
  floorplans: Array<{ id: number; name: string }>;
}

export interface LiveBoardPayload {
  board: MonitoringBoard;
  zabbix: ZabbixSnapshot;
  netbox: {
    total_devices: number;
    switches_and_routers: number;
    total_cables: number;
    by_site: Array<{ label: string; count: number }>;
    by_role: Array<{ label: string; count: number }>;
  };
  widget_data: Record<string, Record<string, unknown>>;
  server_time_iso: string;
}

export interface SyncLog {
  id: number;
  status: string;
  trigger_type: string;
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  counts: Record<string, number>;
  error_message: string;
  netbox_url: string;
}

export interface SyncStatus {
  is_syncing: boolean;
  netbox_configured: boolean;
  netbox_url: string;
  last_success_at: string | null;
  last_attempt: SyncLog | null;
  cached_counts: Record<string, number>;
}

export interface NetBoxTestResult {
  reachable: boolean;
  netbox_url: string;
  netbox_version: string | null;
  python_version: string | null;
  latency_ms: number | null;
  error: string | null;
}

export interface BreakdownItem {
  label: string;
  count: number;
  color?: string | null;
}

export interface OverviewData {
  kpis: {
    devices: number;
    switches: number;
    interfaces: number;
    ip_addresses: number;
    vlans: number;
    sites: number;
    cables: number;
    racks: number;
  };
  sites_breakdown: BreakdownItem[];
  roles_breakdown: BreakdownItem[];
  status_breakdown: BreakdownItem[];
  sync_status: SyncStatus;
  recent_devices: Array<{
    id: number;
    name: string;
    role_name: string;
    site_name: string;
    primary_ip4: string;
    device_type_model: string;
    status: string;
    is_switch: boolean;
  }>;
}

export interface SearchHit {
  category: "device" | "interface" | "ip_address" | "vlan" | "site" | "location" | "role" | "cable" | string;
  id: number;
  title: string;
  subtitle: string;
  badge: string;
  status: string;
  device_id: number | null;
  meta: Record<string, unknown>;
}

export interface SearchResponse {
  query: string;
  total: number;
  results: SearchHit[];
}

export interface DeviceFilters {
  sites: Array<{ id: number; name: string }>;
  roles: Array<{ id: number; name: string; slug: string; color: string }>;
  statuses: string[];
}

export interface DeviceSummary {
  id: number;
  name: string;
  status: string;
  site_id: number | null;
  site_name: string;
  location_name: string;
  rack_name: string;
  role_id: number | null;
  role_name: string;
  role_slug: string;
  role_color: string;
  manufacturer_name: string;
  device_type_model: string;
  primary_ip4: string;
  serial: string;
  asset_tag: string;
  is_switch: boolean;
  interface_count: number;
  connected_interface_count: number;
}

export interface InterfaceItem {
  id: number;
  name: string;
  label: string;
  type_value: string;
  type_label: string;
  enabled: boolean;
  mgmt_only: boolean;
  speed: number | null;
  duplex: string;
  mtu: number | null;
  mac_address: string;
  description: string;
  mode: string;
  untagged_vlan: VlanRef | null;
  tagged_vlans: VlanRef[];
  ip_addresses: string[];
  cable_id: number | null;
  cable_label: string;
  cable_status: string;
  cable_type: string;
  connected_device_id: number | null;
  connected_device_name: string;
  connected_interface_name: string;
  is_uplink: boolean;
}

export interface NeighborItem {
  device_id: number | null;
  device_name: string;
  device_role: string;
  device_ip: string;
  local_interface: string;
  remote_interface: string;
  cable_id: number;
  cable_label: string;
  cable_status: string;
}

export interface DeviceDetail extends DeviceSummary {
  rack_position: string;
  platform_name: string;
  primary_ip6: string;
  description: string;
  comments: string;
  tags: string[];
  netbox_url: string;
  pacer_notes: string;
  pacer_tags: string[];
  vlans: VlanRef[];
  neighbors: NeighborItem[];
  interfaces: InterfaceItem[];
}

export interface PathNode {
  device_id: number | null;
  name: string;
  role_name: string;
  role_slug: string;
  tier: "core" | "distribution" | "access" | "endpoint" | "unknown" | string;
  primary_ip4: string;
  site_name: string;
  device_type_model: string;
  status: string;
}

export interface PathSegment {
  hop_index: number;
  status: "confirmed" | "missing" | "undocumented" | string;
  from_node: PathNode;
  to_node: PathNode | null;
  from_interface: string;
  to_interface: string;
  cable_id: number | null;
  cable_label: string;
  cable_type: string;
  cable_status: string;
  vlans: string[];
  note: string;
}

export interface PathTraceResult {
  source_device: PathNode;
  target_device: PathNode | null;
  reached_core: boolean;
  complete: boolean;
  total_hops: number;
  summary: string;
  segments: PathSegment[];
}

export interface DeviceLabelItem {
  id: number;
  name: string;
  suggested_name: string;
  display_hostname: string;
  is_standard_name: boolean;
  role_name: string;
  site_id: number | null;
  site_name: string;
  site_code: string;
  location_name: string;
  rack_name: string;
  rack_position: string;
  primary_ip4: string;
  hardware_model: string;
  serial: string;
  asset_tag: string;
  status: string;
  qr_url: string;
  qr_svg: string;
  tspl: string;
}

export interface CableLabelItem {
  id: number;
  current_label: string;
  suggested_label: string;
  effective_label: string;
  is_labeled: boolean;
  is_standard: boolean;
  site_code: string;
  cable_class: string;
  class_title: string;
  jacket_color: string;
  suggested_color_hex: string;
  current_color: string;
  status: string;
  type: string;
  side_a_device_id: number | null;
  side_a_device: string;
  side_a_port: string;
  side_a_role: string;
  side_a_location: string;
  side_a_rack: string;
  side_b_device_id: number | null;
  side_b_device: string;
  side_b_port: string;
  side_b_role: string;
  side_b_location: string;
  side_b_rack: string;
  qr_url: string;
  qr_svg: string;
  tspl?: string;
}

export interface BulkPingItem {
  device_id: number;
  name: string;
  role_name: string;
  site_name: string;
  location_name: string;
  netbox_status: string;
  ip: string;
  state: "online" | "offline" | "no_ip" | "invalid_ip";
  reachable: boolean | null;
  packet_loss_pct: number | null;
  avg_rtt_ms: number | null;
  drift: string;
}

export interface BulkPingResponse {
  source: string;
  duration_ms: number;
  summary: {
    total: number;
    online: number;
    offline: number;
    no_ip: number;
    drift_count: number;
    overall_avg_rtt_ms: number | null;
  };
  results: BulkPingItem[];
}

export interface Bottleneck1GItem {
  endpoint_id: number;
  endpoint_name: string;
  endpoint_role: string;
  location_name: string;
  site_name: string;
  chain_type: string;
  via_device_id: number | null;
  via_device_name: string;
  via_device_model: string;
  switch_id: number | null;
  switch_name: string;
  switch_port: string;
  max_speed_mbps: number;
  blocks_1g: boolean;
  remediation: string;
}

export interface DeviceHygieneItem {
  device_id: number;
  current_name: string;
  suggested_name: string;
  role_name: string;
  site_name: string;
  location_name: string;
  primary_ip4: string;
  model: string;
  is_vm: boolean;
  flags: string[];
}

export interface InterfaceHygieneItem {
  interface_id: number;
  device_id: number;
  device_name: string;
  current_name: string;
  suggested_name: string;
  suggested_description: string;
  reason: string;
}

export interface AuditReport {
  summary: {
    total_devices: number;
    compliant_devices: number;
    devices_with_gaps: number;
    total_cables: number;
    labeled_cables: number;
    unlabeled_cables: number;
    pc_1g_bottlenecks: number;
    daisy_chains_total: number;
    interface_gaps: number;
  };
  bottlenecks_1g: Bottleneck1GItem[];
  device_hygiene: DeviceHygieneItem[];
  cable_hygiene: CableLabelItem[];
  interface_hygiene: InterfaceHygieneItem[];
}

export interface NetBoxPushPayload {
  write_token?: string;
  cable_updates?: Array<{ cable_id: number; label: string; color?: string }>;
  device_updates?: Array<{
    device_id: number;
    name?: string;
    description?: string;
    asset_tag?: string;
    status?: string;
  }>;
  interface_updates?: Array<{
    interface_id: number;
    name?: string;
    description?: string;
  }>;
  auto_resync?: boolean;
}

export interface NetBoxPushResult {
  applied: number;
  failed: number;
  errors: Array<{ type: string; id: number; status: number; error: string }>;
  auto_resynced: boolean;
}

export interface DiagnosticSource {
  id: number;
  name: string;
  ip: string;
  role: string;
  vendor: "cisco" | "mikrotik" | string;
  model: string;
}

export interface DiagnosticSourcesResponse {
  ssh_defaults_configured: boolean;
  default_ssh_username: string;
  sources: DiagnosticSource[];
}

export interface FloorPlanSummary {
  id: number;
  name: string;
  site_id: number | null;
  site_name: string;
  building: string;
  floor_label: string;
  has_image: boolean;
  description: string;
  zone_count: number;
  pin_count: number;
  updated_at: string;
}

export interface FloorPlanLocationRef {
  id: number;
  name: string;
  site_id: number | null;
  site_name: string;
  area_code: string;
}

export interface FloorPlanListResponse {
  floorplans: FloorPlanSummary[];
  sites: Array<{ id: number; name: string }>;
  locations: FloorPlanLocationRef[];
}

export interface FloorPlanZone {
  id: number;
  location_id: number | null;
  label: string;
  area_code: string;
  x_pct: number;
  y_pct: number;
  w_pct: number;
  h_pct: number;
  color: string;
}

export interface FloorPlanPin {
  id: number;
  device_id: number;
  name: string;
  role_name: string;
  role_slug: string;
  role_color: string;
  status: string;
  primary_ip4: string;
  site_name: string;
  location_name: string;
  rack_name: string;
  model: string;
  x_pct: number;
  y_pct: number;
  external_links: Array<{
    peer_id: number;
    peer_name: string;
    peer_role: string;
    local_port: string;
    remote_port: string;
    cable_label: string;
  }>;
}

export interface FloorPlanEdge {
  cable_id: number;
  label: string;
  cable_class: string;
  color: string;
  from_device_id: number;
  from_port: string;
  to_device_id: number;
  to_port: string;
}

export interface FloorPlanDetail {
  id: number;
  name: string;
  site_id: number | null;
  site_name: string;
  building: string;
  floor_label: string;
  image_data: string;
  description: string;
  zones: FloorPlanZone[];
  pins: FloorPlanPin[];
  edges: FloorPlanEdge[];
}
