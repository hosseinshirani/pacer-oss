import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Network,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Tv,
  Users,
  X,
} from "lucide-react";
import { api, formatRelativeTime, hasPermission } from "../api/client";
import type { PacerUser, SyncStatus } from "../types";

const NAV_ITEMS = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true, perm: "overview" },
  { to: "/search", label: "Global Search", icon: Search, end: false, perm: "search" },
  { to: "/devices", label: "Devices & Switches", icon: Server, end: false, perm: "devices" },
  { to: "/topology", label: "Topology Map", icon: Network, end: false, perm: "topology" },
  { to: "/floorplans", label: "Floor Plans", icon: Map, end: false, perm: "floorplans" },
  { to: "/path-trace", label: "Path Trace", icon: GitBranch, end: false, perm: "path_trace" },
  { to: "/bulk-ping", label: "Bulk Ping Sweep", icon: Radio, end: false, perm: "bulk_ping" },
  { to: "/labels", label: "Label & QR Studio", icon: QrCode, end: false, perm: "labels" },
  { to: "/audit", label: "Hygiene & 1G Audit", icon: ShieldCheck, end: false, perm: "audit" },
  { to: "/tv-studio", label: "TV Monitor Studio", icon: Tv, end: false, perm: "tv_studio_view" },
  { to: "/users", label: "Users & Roles", icon: Users, end: false, perm: "users_admin" },
  { to: "/sync", label: "NetBox Sync", icon: RefreshCw, end: false, perm: "overview" },
];

interface LayoutProps {
  user?: PacerUser | null;
  authEnabled?: boolean;
  onLogout?: () => void;
}

export function Layout({ user, authEnabled, onLogout }: LayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [quickQuery, setQuickQuery] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isKioskMode =
    user?.role === "tv_kiosk" || new URLSearchParams(location.search).get("kiosk") === "1";

  // Auto-close mobile drawer whenever route changes
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (isKioskMode || !hasPermission(user, "overview")) return;
    let active = true;
    const load = () => {
      api
        .getSyncStatus()
        .then((s) => {
          if (active) setSyncStatus(s);
        })
        .catch(() => {
          // ignore transient sidebar poll errors
        });
    };
    load();
    const timer = window.setInterval(load, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isKioskMode, user]);

  useEffect(() => {
    if (isKioskMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        navigate("/search");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate, isKioskMode]);

  // Pure full-bleed TV Kiosk mode (100" Samsung Lobby TV — zero sidebar/header)
  if (isKioskMode) {
    return (
      <div className="min-h-screen bg-[#050811] text-slate-100">
        <Outlet />
      </div>
    );
  }

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickQuery.trim();
    if (trimmed) {
      navigate(`/search?q=${encodeURIComponent(trimmed)}`);
      setQuickQuery("");
    }
  };

  const visibleNavItems = NAV_ITEMS.filter((item) => hasPermission(user, item.perm));
  const syncHealthy = syncStatus?.last_attempt?.status === "success";
  const syncFailed = syncStatus?.last_attempt?.status === "failed";

  return (
    <div className="flex min-h-screen bg-noc-bg text-slate-100">
      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar (Fixed on lg+, Slide-Out Drawer on Mobile/Tablet) */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-800/90 bg-noc-surface transition-transform duration-200 lg:z-30 lg:w-60 lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-14 items-center justify-between gap-2.5 border-b border-slate-800/90 px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-cyan-500/40 bg-cyan-500/15 text-cyan-400">
              <Activity className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-wide text-slate-100">PACER</div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
                Pacer NOC · v3
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
          {visibleNavItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "border border-cyan-500/30 bg-cyan-500/10 text-cyan-300"
                    : "border border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-100"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Bottom NetBox Sync Health + Footer */}
        <div className="border-t border-slate-800/90 p-3">
          {hasPermission(user, "overview") && (
            <button
              type="button"
              onClick={() => navigate("/sync")}
              className="w-full rounded-md border border-slate-800 bg-noc-bg/90 p-2.5 text-left transition-colors hover:border-slate-700"
            >
              <div className="flex items-center justify-between text-[11px] font-medium">
                <span className="text-slate-400">NetBox Sync</span>
                <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      syncStatus?.is_syncing
                        ? "bg-cyan-400 animate-pulse"
                        : syncHealthy
                          ? "bg-emerald-400"
                          : syncFailed
                            ? "bg-rose-400"
                            : "bg-slate-500"
                    }`}
                  />
                  {syncStatus?.is_syncing
                    ? "Syncing"
                    : syncHealthy
                      ? "Healthy"
                      : syncFailed
                        ? "Error"
                        : "Pending"}
                </span>
              </div>
              <div className="mt-1 truncate font-mono text-[11px] text-slate-300">
                Last: {formatRelativeTime(syncStatus?.last_success_at)}
              </div>
            </button>
          )}
          <div className="mt-2.5 text-center font-mono text-[10px] leading-tight text-slate-500">
            <div className="font-semibold text-slate-400">Pacer NOC · Open Source</div>
            <div>NetBox + Zabbix</div>
          </div>
        </div>
      </aside>

      {/* Main Content Area (Full Width on Phone, pl-60 on Desktop lg+) */}
      <div className="noc-main-shell flex min-w-0 flex-1 flex-col lg:pl-60">
        {/* Top Utility Bar */}
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-2 sm:gap-4 border-b border-slate-800/90 bg-noc-bg/95 px-3 sm:px-6 backdrop-blur">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-800 bg-noc-surface text-slate-300 hover:border-cyan-500/40 hover:text-cyan-300 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            {hasPermission(user, "search") && (
              <form onSubmit={handleQuickSearch} className="relative min-w-0 flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  placeholder="Search device, cable, IP, MAC..."
                  className="noc-input w-full !pl-9 pr-3 sm:pr-14 py-1.5 text-xs"
                />
                <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline">
                  ⌘K
                </kbd>
              </form>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5 text-xs text-slate-400">
            <span className="hidden font-mono text-[11px] text-slate-500 xl:inline">
              Pacer NOC
            </span>
            <span className="hidden rounded border border-slate-800 bg-noc-surface px-2 py-1 font-mono text-[11px] text-slate-300 md:inline">
              NetBox + Zabbix
            </span>
            {authEnabled && user && (
              <div className="flex items-center gap-1.5">
                <span className="max-w-[90px] sm:max-w-none truncate rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 font-mono text-[11px] text-cyan-200">
                  {user.username}
                </span>
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    title="Sign out"
                    className="rounded border border-slate-800 bg-noc-surface p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="noc-main-content flex-1 p-3 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
