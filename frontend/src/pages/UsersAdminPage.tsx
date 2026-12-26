import { useEffect, useState } from "react";
import {
  Check,
  Edit3,
  Plus,
  Shield,
  Trash2,
  Tv,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { MonitoringBoard, PacerUser } from "../types";

const PERM_LABELS: Record<string, string> = {
  overview: "Overview Dashboard",
  search: "Global Search",
  devices: "Devices, Interfaces & Ping",
  topology: "Topology Map",
  floorplans: "Floor Plans",
  path_trace: "Multi-Hop Path Trace",
  bulk_ping: "Bulk Ping Sweep",
  remote_ssh: "Remote Switch/Router SSH Ping",
  labels: "Label & QR Studio",
  audit: "Hygiene & 1G Audit",
  netbox_write: "Push Approved Changes to NetBox",
  netbox_sync: "Trigger NetBox Sync",
  tv_studio_view: "View TV Monitoring Studio",
  tv_studio_edit: "Edit/Customize TV Boards",
  users_admin: "Manage Users & Permissions",
};

export function UsersAdminPage() {
  const [users, setUsers] = useState<PacerUser[]>([]);
  const [allPerms, setAllPerms] = useState<string[]>([]);
  const [rolePresets, setRolePresets] = useState<Record<string, string[]>>({});
  const [boards, setBoards] = useState<MonitoringBoard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<PacerUser | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("viewer");
  const [isActive, setIsActive] = useState(true);
  const [perms, setPerms] = useState<string[]>([]);
  const [allowedBoards, setAllowedBoards] = useState<number[]>([]);
  const [defaultRoute, setDefaultRoute] = useState("/");
  const [saving, setSaving] = useState(false);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3500);
  };

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, bRes] = await Promise.all([api.getUsers(), api.getMonitoringBoards()]);
      setUsers(uRes.users);
      setAllPerms(uRes.all_permissions);
      setRolePresets(uRes.role_presets);
      setBoards(bRes.boards);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openCreateModal = (presetRole = "viewer") => {
    setEditingUser(null);
    setUsername(presetRole === "tv_kiosk" ? "lobby-tv" : "");
    setDisplayName(presetRole === "tv_kiosk" ? "Lobby 4K TV Wallboard" : "");
    setPassword("");
    setRole(presetRole);
    setIsActive(true);
    setPerms(rolePresets[presetRole] || ["tv_studio_view"]);
    const firstBoardId = boards[0]?.id;
    setAllowedBoards(presetRole === "tv_kiosk" && firstBoardId ? [firstBoardId] : []);
    setDefaultRoute(
      presetRole === "tv_kiosk"
        ? firstBoardId
          ? `/tv-studio?board=${firstBoardId}&kiosk=1`
          : "/tv-studio?kiosk=1"
        : "/"
    );
    setModalOpen(true);
  };

  const openEditModal = (u: PacerUser) => {
    setEditingUser(u);
    setUsername(u.username);
    setDisplayName(u.display_name);
    setPassword("");
    setRole(u.role);
    setIsActive(u.is_active);
    setPerms(u.permissions || []);
    setAllowedBoards(u.allowed_tv_boards || []);
    setDefaultRoute(u.default_route || "/");
    setModalOpen(true);
  };

  const handleRoleChange = (nextRole: string) => {
    setRole(nextRole);
    setPerms(rolePresets[nextRole] || []);
    if (nextRole === "tv_kiosk") {
      const firstId = allowedBoards[0] ?? boards[0]?.id;
      if (firstId && allowedBoards.length === 0) setAllowedBoards([firstId]);
      setDefaultRoute(firstId ? `/tv-studio?board=${firstId}&kiosk=1` : "/tv-studio?kiosk=1");
    } else if (defaultRoute.includes("kiosk=1")) {
      setDefaultRoute("/");
    }
  };

  const togglePerm = (p: string) => {
    setPerms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };

  const toggleBoard = (bid: number) => {
    setAllowedBoards((prev) => {
      const next = prev.includes(bid) ? prev.filter((x) => x !== bid) : [...prev, bid];
      if (role === "tv_kiosk") {
        setDefaultRoute(next[0] ? `/tv-studio?board=${next[0]}&kiosk=1` : "/tv-studio?kiosk=1");
      }
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editingUser) {
        await api.updateUser(editingUser.id, {
          display_name: displayName.trim(),
          password: password.trim() || undefined,
          role,
          is_active: isActive,
          permissions: perms,
          allowed_tv_boards: allowedBoards,
          default_route: defaultRoute.trim() || "/",
        });
        flash(`Updated user "${editingUser.username}".`);
      } else {
        await api.createUser({
          username: username.trim(),
          display_name: displayName.trim() || username.trim(),
          password,
          role,
          is_active: isActive,
          permissions: perms,
          allowed_tv_boards: allowedBoards,
          default_route: defaultRoute.trim() || "/",
        });
        flash(`Created user "${username.trim()}".`);
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save user");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (u: PacerUser) => {
    if (!window.confirm(`Delete account "${u.username}"?`)) return;
    try {
      await api.deleteUser(u.id);
      flash(`Deleted account "${u.username}".`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const boardNameById = new Map(boards.map((b) => [b.id, b.name]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-cyan-400" />
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-100">
              Users, Roles & TV Kiosk Permissions
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Create IT staff accounts with granular module permissions, or create locked{" "}
            <strong className="text-cyan-300">TV Kiosk</strong> accounts that boot straight into a
            specific 100&quot; Lobby TV Monitoring board and cannot access anything else.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => openCreateModal("tv_kiosk")}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-medium text-emerald-200 hover:bg-emerald-500/25"
          >
            <Tv className="h-3.5 w-3.5" />
            + New Lobby TV Kiosk User
          </button>
          <button
            type="button"
            onClick={() => openCreateModal("operator")}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 font-medium text-cyan-200 hover:bg-cyan-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            + New Staff Account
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

      <div className="noc-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-noc-elevated font-mono text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Username</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Permissions Scope</th>
                <th className="px-4 py-2.5">TV Board Lock</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Loading user accounts...
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-semibold text-cyan-300">{u.username}</div>
                      <div className="text-[11px] text-slate-400">{u.display_name}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] uppercase ${
                          u.role === "admin"
                            ? "border-violet-500/40 bg-violet-500/15 text-violet-200"
                            : u.role === "tv_kiosk"
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                              : u.role === "operator"
                                ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-200"
                                : "border-slate-700 bg-slate-800 text-slate-300"
                        }`}
                      >
                        {u.role === "tv_kiosk" ? (
                          <Tv className="h-3 w-3" />
                        ) : (
                          <Shield className="h-3 w-3" />
                        )}
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {u.role === "admin" ? (
                        <span className="font-mono text-[11px] text-violet-300">
                          Full Administrator ({allPerms.length} scopes)
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {(u.permissions || []).slice(0, 5).map((p) => (
                            <span
                              key={p}
                              className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300"
                            >
                              {p}
                            </span>
                          ))}
                          {(u.permissions || []).length > 5 && (
                            <span className="font-mono text-[10px] text-slate-400">
                              +{u.permissions.length - 5} more
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {u.allowed_tv_boards.length > 0 ? (
                        <div className="space-y-0.5 text-emerald-300">
                          {u.allowed_tv_boards.map((bid) => (
                            <div key={bid}>
                              🔒 #{bid} {boardNameById.get(bid) || ""}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-500">All permitted boards</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] uppercase ${
                          u.is_active
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {u.is_active ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:border-cyan-500/40"
                        >
                          <Edit3 className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(u)}
                          className="rounded border border-slate-800 bg-noc-bg p-1 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit User Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSave}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-noc-surface shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <UserCheck className="h-4 w-4 text-cyan-400" />
                {editingUser ? `Edit User · ${editingUser.username}` : "Create Pacer Account"}
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-slate-300">Username *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingUser)}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. lobby-tv or ali.tech"
                    className="noc-input mt-1 w-full font-mono text-xs disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-slate-300">Display Name</label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder='e.g. Lobby 100" Samsung TV'
                    className="noc-input mt-1 w-full text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-slate-300">
                    Password {editingUser ? "(leave blank to keep)" : "*"}
                  </label>
                  <input
                    type="password"
                    required={!editingUser}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="noc-input mt-1 w-full font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-300">Role Preset</label>
                  <select
                    value={role}
                    onChange={(e) => handleRoleChange(e.target.value)}
                    className="noc-input mt-1 w-full text-xs"
                  >
                    <option value="tv_kiosk">TV Kiosk (Locked TV Display ONLY)</option>
                    <option value="viewer">Viewer (Read-Only NOC)</option>
                    <option value="operator">Operator (IT Technician)</option>
                    <option value="admin">Admin (Full Access)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300">Landing Route After Login</label>
                  <input
                    type="text"
                    value={defaultRoute}
                    onChange={(e) => setDefaultRoute(e.target.value)}
                    className="noc-input mt-1 w-full font-mono text-xs"
                  />
                </div>
              </div>

              {/* TV Monitoring Board Lock */}
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/15 p-3.5 space-y-2">
                <div className="font-semibold text-emerald-300">
                  Assign Specific TV Monitoring Board(s) (Locks Kiosk / Viewer to Selected Boards Only)
                </div>
                {boards.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    No TV boards created yet. Go to <strong>TV Monitor Studio</strong> first and
                    click <strong>Create 100&quot; Lobby TV Preset</strong>.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {boards.map((b) => {
                      const checked = allowedBoards.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => toggleBoard(b.id)}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-[11px] transition ${
                            checked
                              ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                              : "border-slate-700 bg-noc-bg text-slate-400"
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                          #{b.id} · {b.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Granular Module Permissions */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-200">
                    Granular Permissions ({role === "admin" ? "All Granted" : `${perms.length} selected`})
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                    />
                    <span>Account Enabled</span>
                  </label>
                </div>

                <div className="grid gap-1.5 sm:grid-cols-2">
                  {allPerms.map((p) => {
                    const checked = role === "admin" || perms.includes(p);
                    return (
                      <label
                        key={p}
                        className={`flex cursor-pointer items-center gap-2 rounded border px-2.5 py-1.5 ${
                          checked
                            ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-100"
                            : "border-slate-800 bg-noc-bg/60 text-slate-400"
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={role === "admin"}
                          checked={checked}
                          onChange={() => togglePerm(p)}
                        />
                        <span className="truncate">{PERM_LABELS[p] || p}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-800 px-5 py-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded border border-cyan-500/50 bg-cyan-500/20 px-4 py-1.5 font-semibold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50"
              >
                {saving ? "Saving..." : editingUser ? "Save Changes" : "Create Account"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
