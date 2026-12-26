import type {
  AuditReport,
  AuthConfig,
  AuthLoginResponse,
  AuthMeResponse,
  BulkPingResponse,
  CableLabelItem,
  DeviceDetail,
  DeviceFilters,
  DeviceLabelItem,
  DeviceSummary,
  DiagnosticSourcesResponse,
  FloorPlanDetail,
  FloorPlanListResponse,
  LiveBoardPayload,
  MonitoringBoard,
  MonitoringBoardsResponse,
  NetBoxPushPayload,
  NetBoxPushResult,
  NetBoxTestResult,
  OverviewData,
  PacerUser,
  PathTraceResult,
  SearchResponse,
  SyncLog,
  SyncStatus,
  UsersListResponse,
  ZabbixItem,
  ZabbixSnapshot,
  ZabbixTestResult,
} from "../types";

const AUTH_TOKEN_KEY = "pacer_auth_token";
const AUTH_USER_KEY = "pacer_auth_user";

export function getAuthToken(): string {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function getStoredUsername(): string {
  try {
    return window.localStorage.getItem(AUTH_USER_KEY) || "";
  } catch {
    return "";
  }
}

export function setAuthSession(token: string, username: string): void {
  try {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    window.localStorage.setItem(AUTH_USER_KEY, username);
  } catch {
    // ignore storage errors
  }
}

export function clearAuthSession(): void {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
    window.localStorage.removeItem(AUTH_USER_KEY);
  } catch {
    // ignore storage errors
  }
}

/** Drop-in replacement for window.fetch that attaches the Pacer session token. */
export async function authFetch(input: string, init?: RequestInit): Promise<Response> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  if (init?.headers) {
    Object.assign(headers, init.headers as Record<string, string>);
  }
  const res = await fetch(input, { ...init, headers });
  if (res.status === 401) {
    clearAuthSession();
    window.dispatchEvent(new CustomEvent("pacer:unauthorized"));
  }
  return res;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  if (init?.headers) {
    Object.assign(headers, init.headers as Record<string, string>);
  }

  const res = await fetch(path, {
    ...init,
    headers,
  });

  if (res.status === 401 && !path.startsWith("/api/auth/login")) {
    clearAuthSession();
    window.dispatchEvent(new CustomEvent("pacer:unauthorized"));
  }

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.detail) {
        if (typeof body.detail === "string") {
          message = body.detail;
        } else if (Array.isArray(body.detail)) {
          // FastAPI 422 validation errors -> "field: message; field: message"
          message = body.detail
            .map((d: { loc?: Array<string | number>; msg?: string }) => {
              const field = (d.loc || []).filter((p) => p !== "body").join(".");
              return field ? `${field}: ${d.msg ?? "invalid"}` : d.msg ?? "invalid";
            })
            .join("; ");
        } else {
          message = JSON.stringify(body.detail);
        }
      }
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getAuthConfig: () => request<AuthConfig>("/api/auth/config"),
  login: (username: string, password: string) =>
    request<AuthLoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  getMe: () => request<AuthMeResponse>("/api/auth/me"),

  getOverview: () => request<OverviewData>("/api/overview"),

  globalSearch: (q: string) =>
    request<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}`),

  getDeviceFilters: () => request<DeviceFilters>("/api/devices/filters"),

  getDevices: (params?: {
    q?: string;
    site_id?: string;
    role_id?: string;
    status?: string;
    switches_only?: boolean;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set("q", params.q);
    if (params?.site_id) sp.set("site_id", params.site_id);
    if (params?.role_id) sp.set("role_id", params.role_id);
    if (params?.status) sp.set("status", params.status);
    if (params?.switches_only) sp.set("switches_only", "true");
    const qs = sp.toString();
    return request<DeviceSummary[]>(`/api/devices${qs ? `?${qs}` : ""}`);
  },

  getDeviceDetail: (id: number | string) => request<DeviceDetail>(`/api/devices/${id}`),

  resolveDeviceQr: (identifier: string) =>
    request<DeviceDetail>(`/api/devices/resolve/${encodeURIComponent(identifier)}`),

  updateDeviceMetadata: (id: number, notes: string, customTags: string[]) =>
    request(`/api/devices/${id}/metadata`, {
      method: "PUT",
      body: JSON.stringify({ notes, custom_tags: customTags }),
    }),

  tracePath: (sourceDeviceId: number, targetDeviceId?: number | null) => {
    const sp = new URLSearchParams({ source_device_id: String(sourceDeviceId) });
    if (targetDeviceId) sp.set("target_device_id", String(targetDeviceId));
    return request<PathTraceResult>(`/api/path-trace?${sp.toString()}`);
  },

  getDeviceLabels: (params?: {
    q?: string;
    site_id?: string;
    role_id?: string;
    ids?: string;
    public_url?: string;
    use_standard_names?: boolean;
    width_mm?: number;
    height_mm?: number;
    dpi?: number;
    org_name?: string;
    fields?: string[];
    show_header?: boolean;
    show_qr?: boolean;
    qr_position?: "left" | "right";
    show_footer_url?: boolean;
    custom_footer?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set("q", params.q);
    if (params?.site_id) sp.set("site_id", params.site_id);
    if (params?.role_id) sp.set("role_id", params.role_id);
    if (params?.ids) sp.set("ids", params.ids);
    if (params?.public_url) sp.set("public_url", params.public_url);
    if (params?.use_standard_names) sp.set("use_standard_names", "true");
    if (params?.width_mm !== undefined) sp.set("width_mm", String(params.width_mm));
    if (params?.height_mm !== undefined) sp.set("height_mm", String(params.height_mm));
    if (params?.dpi !== undefined) sp.set("dpi", String(params.dpi));
    if (params?.org_name !== undefined) sp.set("org_name", params.org_name);
    if (params?.fields !== undefined) sp.set("fields", params.fields.join(","));
    if (params?.show_header !== undefined) sp.set("show_header", String(params.show_header));
    if (params?.show_qr !== undefined) sp.set("show_qr", String(params.show_qr));
    if (params?.qr_position) sp.set("qr_position", params.qr_position);
    if (params?.show_footer_url !== undefined) sp.set("show_footer_url", String(params.show_footer_url));
    if (params?.custom_footer) sp.set("custom_footer", params.custom_footer);
    const qs = sp.toString();
    return request<DeviceLabelItem[]>(`/api/labels/devices${qs ? `?${qs}` : ""}`);
  },

  getCableLabels: (params?: {
    q?: string;
    site_code?: string;
    cable_class?: string;
    device_id?: string;
    unlabeled_only?: boolean;
    public_url?: string;
    fold_gap_mm?: number;
    width_mm?: number;
    height_mm?: number;
    dpi?: number;
    org_name?: string;
    show_qr?: boolean;
    show_ports?: boolean;
    show_class?: boolean;
    show_brand?: boolean;
    dual_end?: boolean;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set("q", params.q);
    if (params?.site_code) sp.set("site_code", params.site_code);
    if (params?.cable_class) sp.set("cable_class", params.cable_class);
    if (params?.device_id) sp.set("device_id", params.device_id);
    if (params?.unlabeled_only) sp.set("unlabeled_only", "true");
    if (params?.public_url) sp.set("public_url", params.public_url);
    if (params?.fold_gap_mm !== undefined) sp.set("fold_gap_mm", String(params.fold_gap_mm));
    if (params?.width_mm !== undefined) sp.set("width_mm", String(params.width_mm));
    if (params?.height_mm !== undefined) sp.set("height_mm", String(params.height_mm));
    if (params?.dpi !== undefined) sp.set("dpi", String(params.dpi));
    if (params?.org_name !== undefined) sp.set("org_name", params.org_name);
    if (params?.show_qr !== undefined) sp.set("show_qr", String(params.show_qr));
    if (params?.show_ports !== undefined) sp.set("show_ports", String(params.show_ports));
    if (params?.show_class !== undefined) sp.set("show_class", String(params.show_class));
    if (params?.show_brand !== undefined) sp.set("show_brand", String(params.show_brand));
    if (params?.dual_end !== undefined) sp.set("dual_end", String(params.dual_end));
    const qs = sp.toString();
    return request<CableLabelItem[]>(`/api/labels/cables${qs ? `?${qs}` : ""}`);
  },

  resolveCableQr: (identifier: string) =>
    request<CableLabelItem>(`/api/labels/cables/resolve/${encodeURIComponent(identifier)}`),

  runBulkPing: (deviceIds: number[], count = 2, timeoutSec = 1) =>
    request<BulkPingResponse>("/api/tools/bulk-ping", {
      method: "POST",
      body: JSON.stringify({
        device_ids: deviceIds,
        count,
        timeout_sec: timeoutSec,
      }),
    }),

  getDiagnosticSources: () => request<DiagnosticSourcesResponse>("/api/tools/sources"),

  getFloorPlans: () => request<FloorPlanListResponse>("/api/floorplans"),
  seedStarterFloorPlans: (syncCad = false) =>
    request<{ created: number; updated?: number }>(
      `/api/floorplans/seed-starter${syncCad ? "?sync_cad=true" : ""}`,
      { method: "POST" }
    ),
  createFloorPlan: (payload: {
    name: string;
    site_id?: number | null;
    building?: string;
    floor_label?: string;
    image_data?: string;
    description?: string;
  }) =>
    request<{ id: number; name: string }>("/api/floorplans", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getFloorPlanDetail: (fpId: number) => request<FloorPlanDetail>(`/api/floorplans/${fpId}`),
  updateFloorPlan: (
    fpId: number,
    payload: {
      name?: string;
      site_id?: number | null;
      building?: string;
      floor_label?: string;
      image_data?: string;
      description?: string;
    }
  ) =>
    request<{ id: number; name: string; has_image: boolean }>(`/api/floorplans/${fpId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteFloorPlan: (fpId: number) =>
    request<{ deleted: number }>(`/api/floorplans/${fpId}`, { method: "DELETE" }),
  createFloorPlanZone: (
    fpId: number,
    payload: {
      location_id?: number | null;
      label: string;
      area_code?: string;
      x_pct: number;
      y_pct: number;
      w_pct: number;
      h_pct: number;
      color?: string;
    }
  ) =>
    request<{ id: number }>(`/api/floorplans/${fpId}/zones`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateFloorPlanZone: (
    fpId: number,
    zoneId: number,
    payload: {
      location_id?: number | null;
      label: string;
      area_code?: string;
      x_pct: number;
      y_pct: number;
      w_pct: number;
      h_pct: number;
      color?: string;
    }
  ) =>
    request<{ id: number }>(`/api/floorplans/${fpId}/zones/${zoneId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteFloorPlanZone: (fpId: number, zoneId: number) =>
    request<{ deleted: number }>(`/api/floorplans/${fpId}/zones/${zoneId}`, {
      method: "DELETE",
    }),
  upsertFloorPlanPin: (fpId: number, deviceId: number, xPct: number, yPct: number) =>
    request<{ device_id: number; x_pct: number; y_pct: number }>(`/api/floorplans/${fpId}/pins`, {
      method: "PUT",
      body: JSON.stringify({ device_id: deviceId, x_pct: xPct, y_pct: yPct }),
    }),
  deleteFloorPlanPin: (fpId: number, deviceId: number) =>
    request<{ deleted_device_id: number }>(`/api/floorplans/${fpId}/pins/${deviceId}`, {
      method: "DELETE",
    }),

  clearFloorPlanPins: (fpId: number) =>
    request<{ cleared: number }>(`/api/floorplans/${fpId}/pins`, {
      method: "DELETE",
    }),
  autoPlaceFloorPlan: (fpId: number, rearrange = false) =>
    request<{ placed: number; updated?: number; message?: string }>(
      `/api/floorplans/${fpId}/auto-place${rearrange ? "?rearrange=true" : ""}`,
      {
        method: "POST",
      }
    ),

  getAuditReport: () => request<AuditReport>("/api/audit/report"),

  pushToNetBox: (payload: NetBoxPushPayload) =>
    request<NetBoxPushResult>("/api/audit/push-netbox", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getSavedViews: <T = unknown>(page = "devices") =>
    request<T[]>(`/api/saved-views?page=${encodeURIComponent(page)}`),
  createSavedView: <T = unknown>(payload: {
    name: string;
    comment: string;
    page: string;
    filters: Record<string, unknown>;
  }) =>
    request<T>("/api/saved-views", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteSavedView: (id: number) =>
    request<{ deleted: number }>(`/api/saved-views/${id}`, {
      method: "DELETE",
    }),

  getSyncStatus: () => request<SyncStatus>("/api/sync/status"),
  getSyncLogs: () => request<SyncLog[]>("/api/sync/logs"),
  testNetBox: () => request<NetBoxTestResult>("/api/sync/test"),
  runSync: () => request<SyncLog>("/api/sync/run", { method: "POST" }),

  // Multi-User & Permissions Management
  getUsers: () => request<UsersListResponse>("/api/users"),
  createUser: (payload: {
    username: string;
    display_name: string;
    password: string;
    role: string;
    is_active: boolean;
    permissions: string[];
    allowed_tv_boards: number[];
    default_route: string;
  }) =>
    request<PacerUser>("/api/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateUser: (
    userId: number,
    payload: {
      display_name?: string;
      password?: string;
      role?: string;
      is_active?: boolean;
      permissions?: string[];
      allowed_tv_boards?: number[];
      default_route?: string;
    }
  ) =>
    request<PacerUser>(`/api/users/${userId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteUser: (userId: number) =>
    request<{ deleted: number }>(`/api/users/${userId}`, { method: "DELETE" }),

  // Zabbix & 100" TV Monitoring Studio
  testZabbix: (url?: string, token?: string) => {
    const sp = new URLSearchParams();
    if (url) sp.set("url", url);
    if (token) sp.set("token", token);
    const qs = sp.toString();
    return request<ZabbixTestResult>(`/api/monitoring/zabbix/test${qs ? `?${qs}` : ""}`);
  },
  getZabbixLive: (force = false) =>
    request<ZabbixSnapshot>(`/api/monitoring/zabbix/live${force ? "?force=true" : ""}`),
  searchZabbixItems: (q: string, hostId?: string) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (hostId) sp.set("host_id", hostId);
    return request<ZabbixItem[]>(`/api/monitoring/zabbix/items?${sp.toString()}`);
  },
  getMonitoringBoards: () => request<MonitoringBoardsResponse>("/api/monitoring/boards"),
  seedLobbyBoard: () =>
    request<MonitoringBoard>("/api/monitoring/boards/seed-lobby", { method: "POST" }),
  createMonitoringBoard: (payload: Omit<MonitoringBoard, "id" | "created_at" | "updated_at">) =>
    request<MonitoringBoard>("/api/monitoring/boards", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateMonitoringBoard: (
    boardId: number,
    payload: Omit<MonitoringBoard, "id" | "created_at" | "updated_at">
  ) =>
    request<MonitoringBoard>(`/api/monitoring/boards/${boardId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteMonitoringBoard: (boardId: number) =>
    request<{ deleted: number }>(`/api/monitoring/boards/${boardId}`, { method: "DELETE" }),
  getLiveBoard: (boardId: number, force = false) =>
    request<LiveBoardPayload>(
      `/api/monitoring/live-board/${boardId}${force ? "?force=true" : ""}`
    ),
};

export function hasPermission(user: PacerUser | null | undefined, perm: string): boolean {
  if (!user) return true;
  if (user.role === "admin") return true;
  return (user.permissions || []).includes(perm);
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return `${Math.max(diffSec, 0)}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return d.toLocaleString();
}

export function formatSpeed(kbps: number | null | undefined): string {
  if (!kbps) return "—";
  if (kbps >= 1_000_000) return `${kbps / 1_000_000}G`;
  if (kbps >= 1_000) return `${kbps / 1_000}M`;
  return `${kbps}k`;
}
