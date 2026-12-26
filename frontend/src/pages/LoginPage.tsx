import { useState } from "react";
import { Activity, AlertTriangle, Lock } from "lucide-react";
import { api, setAuthSession } from "../api/client";
import type { PacerUser } from "../types";

interface LoginPageProps {
  onSuccess: (user: PacerUser) => void;
}

export function LoginPage({ onSuccess }: LoginPageProps) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.login(username.trim(), password);
      setAuthSession(res.token, res.username);
      const userObj: PacerUser = res.user ?? {
        id: 1,
        username: res.username,
        display_name: res.username,
        role: "admin",
        is_active: true,
        permissions: [],
        allowed_tv_boards: [],
        default_route: "/",
      };
      onSuccess(userObj);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-noc-bg p-4 text-slate-100">
      <div className="w-full max-w-sm space-y-5 rounded-xl border border-slate-800 bg-noc-surface p-6 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-400">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-wide text-slate-100">
              PACER · Open NOC
            </h1>
            <p className="font-mono text-[11px] text-slate-400">
              Network Intelligence & TV Monitoring
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">Username</label>
            <input
              type="text"
              required
              autoFocus
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="noc-input mt-1 w-full font-mono text-xs"
              placeholder="admin or lobby-tv"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="noc-input mt-1 w-full font-mono text-xs"
              placeholder="••••••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-cyan-500/50 bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/30 disabled:opacity-50"
          >
            <Lock className="h-3.5 w-3.5" />
            {loading ? "Signing in..." : "Sign In to Pacer"}
          </button>
        </form>

        <div className="border-t border-slate-800/80 pt-3 text-center font-mono text-[10px] text-slate-500">
          Pacer NOC · Open-Source Network Intelligence
        </div>
      </div>
    </div>
  );
}
