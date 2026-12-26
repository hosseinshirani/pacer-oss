import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { api, clearAuthSession, getAuthToken, hasPermission } from "./api/client";
import { Layout } from "./components/Layout";
import { AuditStudioPage } from "./pages/AuditStudioPage";
import { BulkPingPage } from "./pages/BulkPingPage";
import { DeviceDetailPage } from "./pages/DeviceDetailPage";
import { DevicesPage } from "./pages/DevicesPage";
import { FloorPlansPage } from "./pages/FloorPlansPage";
import { GlobalSearchPage } from "./pages/GlobalSearchPage";
import { LabelsStudioPage } from "./pages/LabelsStudioPage";
import { LoginPage } from "./pages/LoginPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PathTracePage } from "./pages/PathTracePage";
import { CableQrResolvePage, DeviceQrResolvePage } from "./pages/QrResolvePage";
import { SyncPage } from "./pages/SyncPage";
import { TopologyPage } from "./pages/TopologyPage";
import { TvMonitoringStudioPage } from "./pages/TvMonitoringStudioPage";
import { UsersAdminPage } from "./pages/UsersAdminPage";
import type { PacerUser } from "./types";

export default function App() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authEnabled, setAuthEnabled] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<PacerUser | null>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const cfg = await api.getAuthConfig();
        if (!active) return;
        setAuthEnabled(cfg.auth_enabled);
        if (!cfg.auth_enabled) {
          const me = await api.getMe().catch(() => null);
          if (!active) return;
          setAuthenticated(true);
          setCurrentUser(me?.user ?? null);
          setCheckingAuth(false);
          return;
        }
        if (!getAuthToken()) {
          setAuthenticated(false);
          setCheckingAuth(false);
          return;
        }
        const me = await api.getMe();
        if (!active) return;
        setAuthenticated(me.authenticated);
        setCurrentUser(me.user ?? null);
      } catch {
        if (active) {
          setAuthenticated(false);
          setCurrentUser(null);
        }
      } finally {
        if (active) setCheckingAuth(false);
      }
    };

    check();

    const onUnauthorized = () => {
      setAuthenticated(false);
      setCurrentUser(null);
    };
    window.addEventListener("pacer:unauthorized", onUnauthorized);
    return () => {
      active = false;
      window.removeEventListener("pacer:unauthorized", onUnauthorized);
    };
  }, []);

  const handleLogout = () => {
    clearAuthSession();
    setAuthenticated(false);
    setCurrentUser(null);
  };

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-noc-bg font-mono text-xs text-slate-400">
        Initializing Pacer NOC...
      </div>
    );
  }

  if (authEnabled && !authenticated) {
    return (
      <LoginPage
        onSuccess={(user) => {
          setCurrentUser(user);
          setAuthenticated(true);
          if (user.role === "tv_kiosk" && user.default_route) {
            window.history.replaceState({}, "", user.default_route);
          }
        }}
      />
    );
  }

  // Strictly lock tv_kiosk accounts to TV Monitoring Studio ONLY
  const isLockedKiosk = currentUser?.role === "tv_kiosk";
  const kioskTarget = currentUser?.default_route || "/tv-studio?kiosk=1";

  return (
    <BrowserRouter>
      <Routes>
        <Route
          element={
            <Layout user={currentUser} authEnabled={authEnabled} onLogout={handleLogout} />
          }
        >
          {isLockedKiosk ? (
            <>
              <Route
                path="/tv-studio"
                element={<TvMonitoringStudioPage user={currentUser} onLogout={handleLogout} />}
              />
              <Route path="*" element={<Navigate to={kioskTarget} replace />} />
            </>
          ) : (
            <>
              <Route path="/" element={<OverviewPage />} />
              <Route path="/search" element={<GlobalSearchPage />} />
              <Route path="/devices" element={<DevicesPage />} />
              <Route path="/devices/:id" element={<DeviceDetailPage />} />
              <Route path="/topology" element={<TopologyPage />} />
              <Route path="/floorplans" element={<FloorPlansPage />} />
              <Route path="/path-trace" element={<PathTracePage />} />
              <Route path="/bulk-ping" element={<BulkPingPage />} />
              <Route path="/labels" element={<LabelsStudioPage />} />
              <Route path="/audit" element={<AuditStudioPage />} />
              <Route
                path="/tv-studio"
                element={<TvMonitoringStudioPage user={currentUser} onLogout={handleLogout} />}
              />
              {hasPermission(currentUser, "users_admin") && (
                <Route path="/users" element={<UsersAdminPage />} />
              )}
              <Route path="/q/cable/:identifier" element={<CableQrResolvePage />} />
              <Route path="/q/:identifier" element={<DeviceQrResolvePage />} />
              <Route path="/sync" element={<SyncPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </>
          )}
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
