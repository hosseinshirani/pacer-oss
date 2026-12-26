import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowUpDown,
  Bookmark,
  Check,
  ChevronDown,
  GitBranch,
  QrCode,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { DeviceFilters, DeviceSummary } from "../types";
import { StatusPill } from "../components/StatusPill";

type SortKey = "name" | "role_name" | "device_type_model" | "site_name" | "primary_ip4" | "status";

interface SavedTemplate {
  id: number;
  name: string;
  comment: string;
  filters: {
    search?: string;
    site_id?: string;
    role_id?: string;
    status?: string;
    switchesOnly?: boolean;
    sortKey?: SortKey;
    sortAsc?: boolean;
  };
}

const LOCAL_TPL_KEY = "pacer_devices_saved_templates";

function readLocalTemplates(): SavedTemplate[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_TPL_KEY);
    return raw ? (JSON.parse(raw) as SavedTemplate[]) : [];
  } catch {
    return [];
  }
}

function writeLocalTemplates(items: SavedTemplate[]) {
  try {
    window.localStorage.setItem(LOCAL_TPL_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export function DevicesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [devices, setDevices] = useState<DeviceSummary[]>([]);
  const [filters, setFilters] = useState<DeviceFilters>({
    sites: [],
    roles: [],
    statuses: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState(searchParams.get("q") || "");
  const [siteId, setSiteId] = useState(searchParams.get("site_id") || "");
  const [roleId, setRoleId] = useState(searchParams.get("role_id") || "");
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [switchesOnly, setSwitchesOnly] = useState(searchParams.get("switches_only") === "true");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortAsc, setSortAsc] = useState(true);

  // Saved search templates state
  const [templates, setTemplates] = useState<SavedTemplate[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplComment, setTplComment] = useState("");
  const [saving, setSaving] = useState(false);

  const loadTemplates = async () => {
    try {
      const remote = await api.getSavedViews<SavedTemplate>("devices");
      setTemplates(remote);
      return;
    } catch {
      // fall through to local storage
    }
    setTemplates(readLocalTemplates());
  };

  useEffect(() => {
    loadTemplates();
  }, []);

  useEffect(() => {
    api
      .getDeviceFilters()
      .then(setFilters)
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getDevices({
        q: search || undefined,
        site_id: siteId || undefined,
        role_id: roleId || undefined,
        status: status || undefined,
        switches_only: switchesOnly || undefined,
      })
      .then((res) => {
        if (active) setDevices(res || []);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, siteId, roleId, status, switchesOnly]);

  const sortedDevices = useMemo(() => {
    const copy = [...devices];
    copy.sort((a, b) => {
      const av = String(a[sortKey] ?? "").toLowerCase();
      const bv = String(b[sortKey] ?? "").toLowerCase();
      return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
    });
    return copy;
  }, [devices, sortKey, sortAsc]);

  const handleSortClick = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim()) return;
    setSaving(true);
    const payloadFilters = {
      search,
      site_id: siteId,
      role_id: roleId,
      status,
      switchesOnly,
      sortKey,
      sortAsc,
    };
    try {
      await api.createSavedView({
        name: tplName.trim(),
        comment: tplComment.trim(),
        page: "devices",
        filters: payloadFilters,
      });
      setTplName("");
      setTplComment("");
      setSaveModalOpen(false);
      loadTemplates();
    } catch {
      const next: SavedTemplate[] = [
        ...readLocalTemplates(),
        {
          id: Date.now(),
          name: tplName.trim(),
          comment: tplComment.trim(),
          filters: payloadFilters,
        },
      ];
      writeLocalTemplates(next);
      setTplName("");
      setTplComment("");
      setSaveModalOpen(false);
      loadTemplates();
    } finally {
      setSaving(false);
    }
  };

  const applyTemplate = (tpl: SavedTemplate) => {
    const f = tpl.filters || {};
    setSearch(f.search || "");
    setSiteId(f.site_id || "");
    setRoleId(f.role_id || "");
    setStatus(f.status || "");
    setSwitchesOnly(Boolean(f.switchesOnly));
    if (f.sortKey) setSortKey(f.sortKey);
    if (typeof f.sortAsc === "boolean") setSortAsc(f.sortAsc);
    setSearchParams({});
    setMenuOpen(false);
  };

  const deleteTemplate = async (id: number) => {
    try {
      await api.deleteSavedView(id);
    } catch {
      writeLocalTemplates(readLocalTemplates().filter((t) => t.id !== id));
    }
    loadTemplates();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Devices & Switches</h1>
          <p className="text-xs text-slate-400">
            {sortedDevices.length} devices · Click column headers to sort · Save filters as templates
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Saved Templates Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 font-medium text-cyan-200 hover:bg-cyan-500/20"
            >
              <Bookmark className="h-3.5 w-3.5" />
              Saved Templates ({templates.length})
              <ChevronDown className="h-3.5 w-3.5" />
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 top-full z-30 mt-1.5 w-72 rounded-lg border border-slate-700 bg-slate-950 p-2 shadow-2xl">
                  <div className="border-b border-slate-800 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Saved Search Templates
                  </div>
                  {templates.length === 0 ? (
                    <div className="px-2 py-4 text-center text-xs text-slate-500">
                      No templates saved yet. Click "Save Search" to store current filters & sort.
                    </div>
                  ) : (
                    <div className="mt-1 max-h-64 space-y-1 overflow-y-auto">
                      {templates.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-start justify-between gap-2 rounded-md border border-slate-800 bg-slate-900/70 p-2 hover:border-cyan-500/40"
                        >
                          <button
                            type="button"
                            onClick={() => applyTemplate(t)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate font-medium text-cyan-300">{t.name}</div>
                            {t.comment && (
                              <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">
                                {t.comment}
                              </div>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTemplate(t.id)}
                            className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSaveModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-medium text-emerald-200 hover:bg-emerald-500/25"
          >
            <Save className="h-3.5 w-3.5" />
            Save Search
          </button>

          <button
            type="button"
            onClick={() => setSwitchesOnly((v) => !v)}
            className={`rounded-md border px-3 py-1.5 font-medium transition ${
              switchesOnly
                ? "border-cyan-500/50 bg-cyan-500/20 text-cyan-200"
                : "border-slate-700 bg-noc-surface text-slate-300 hover:border-slate-600"
            }`}
          >
            Switches & Core Only
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter hostname, IP, model, serial..."
            className="noc-input w-full !pl-9 py-1.5 text-xs"
          />
        </div>

        <select
          value={siteId}
          onChange={(e) => setSiteId(e.target.value)}
          className="noc-input py-1.5 text-xs"
        >
          <option value="">All Sites</option>
          {filters.sites.map((s) => (
            <option key={s.id} value={String(s.id)}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={roleId}
          onChange={(e) => setRoleId(e.target.value)}
          className="noc-input py-1.5 text-xs"
        >
          <option value="">All Roles</option>
          {filters.roles.map((r) => (
            <option key={r.id} value={String(r.id)}>
              {r.name}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="noc-input py-1.5 text-xs"
        >
          <option value="">All Statuses</option>
          {filters.statuses.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="noc-card border-rose-500/40 p-4 text-xs text-rose-300">{error}</div>
      )}

      {/* Sortable Devices Table */}
      <div className="noc-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-noc-elevated/60 font-mono text-[11px] uppercase text-slate-400">
              <tr>
                {(
                  [
                    ["name", "Device"],
                    ["role_name", "Role"],
                    ["device_type_model", "Hardware"],
                    ["site_name", "Site / Location"],
                    ["primary_ip4", "Primary IP"],
                    ["status", "Status"],
                  ] as [SortKey, string][]
                ).map(([key, label]) => (
                  <th key={key} className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => handleSortClick(key)}
                      className="inline-flex items-center gap-1 hover:text-cyan-300"
                    >
                      <span>{label}</span>
                      <ArrowUpDown className="h-3 w-3 opacity-70" />
                    </button>
                  </th>
                ))}
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                    Loading devices...
                  </td>
                </tr>
              ) : sortedDevices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    No matching devices.
                  </td>
                </tr>
              ) : (
                sortedDevices.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono font-medium text-cyan-300">
                      <Link to={`/devices/${d.id}`} className="hover:underline">
                        {d.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{d.role_name || "—"}</td>
                    <td className="px-4 py-2.5 text-slate-400">{d.device_type_model || "—"}</td>
                    <td className="px-4 py-2.5 text-slate-300">
                      {[d.site_name, d.location_name].filter(Boolean).join(" / ") || "—"}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-cyan-200">{d.primary_ip4 || "—"}</td>
                    <td className="px-4 py-2.5">
                      <StatusPill status={d.status} />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/labels?mode=devices&device=${d.id}`}
                          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/80 px-2 py-1 font-mono text-[11px] text-slate-200 hover:border-teal-500/40 hover:text-teal-200"
                          title="Generate 100x60mm QR Label"
                        >
                          <QrCode className="h-3 w-3" />
                          QR
                        </Link>
                        <Link
                          to={`/path-trace?source=${d.id}`}
                          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/80 px-2 py-1 font-mono text-[11px] text-slate-200 hover:border-cyan-500/40 hover:text-cyan-200"
                        >
                          <GitBranch className="h-3 w-3" />
                          Trace
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Save Template Modal */}
      {saveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveTemplate}
            className="w-full max-w-md space-y-4 rounded-lg border border-slate-700 bg-noc-surface p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Check className="h-4 w-4 text-emerald-400" />
                Save Search Template
              </div>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-300">Template Name *</label>
                <input
                  type="text"
                  required
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="e.g. Offline Phase 1 CCTVs"
                  className="noc-input mt-1 w-full text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-300">Comment / Notes</label>
                <textarea
                  rows={2}
                  value={tplComment}
                  onChange={(e) => setTplComment(e.target.value)}
                  placeholder="Optional note about this filter & sort view..."
                  className="noc-input mt-1 w-full text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-md border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 font-medium text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Template"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
