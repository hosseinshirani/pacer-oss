import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Search } from "lucide-react";
import { api } from "../api/client";
import type { SearchHit } from "../types";
import { StatusPill } from "../components/StatusPill";

const CATEGORY_LABELS: Record<string, string> = {
  device: "Devices",
  cable: "Cables",
  ip_address: "IP Addresses",
  interface: "Interfaces & MACs",
  vlan: "VLANs",
  site: "Sites",
  location: "Locations",
  role: "Device Roles",
};

export function GlobalSearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get("q") || "";
  const [query, setQuery] = useState(initialQ);
  const [results, setResults] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>("all");

  useEffect(() => {
    setQuery(searchParams.get("q") || "");
  }, [searchParams]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setLoading(true);
      api
        .globalSearch(trimmed)
        .then((res) => setResults(res.results))
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  const handleChange = (val: string) => {
    setQuery(val);
    if (val.trim()) {
      setSearchParams({ q: val }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const categories = Array.from(new Set(results.map((r) => r.category)));
  const filtered =
    activeCategory === "all" ? results : results.filter((r) => r.category === activeCategory);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">Global Search</h1>
        <p className="mt-0.5 text-xs text-slate-400">
          Instant search across device names, IPs, MAC addresses, interfaces, VLANs, sites,
          locations, and roles.
        </p>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          autoFocus
          type="text"
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          placeholder="Search e.g. 10.10.20.5, Gi1/0/24, AA:BB:CC, SW-Core-01, CCTV-04, VLAN 100..."
          className="noc-input w-full py-3 !pl-10 pr-4 font-mono text-sm"
        />
      </div>

      {/* Category Filter Pills */}
      {results.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveCategory("all")}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              activeCategory === "all"
                ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-200"
                : "border-slate-800 bg-noc-surface text-slate-400 hover:text-slate-200"
            }`}
          >
            All ({results.length})
          </button>
          {categories.map((cat) => {
            const cnt = results.filter((r) => r.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  activeCategory === cat
                    ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-200"
                    : "border-slate-800 bg-noc-surface text-slate-400 hover:text-slate-200"
                }`}
              >
                {CATEGORY_LABELS[cat] ?? cat} ({cnt})
              </button>
            );
          })}
        </div>
      )}

      {/* Results List */}
      <div className="noc-card divide-y divide-slate-800/80 overflow-hidden">
        {loading && (
          <div className="p-6 text-center text-xs text-slate-400">Searching local inventory...</div>
        )}

        {!loading && !query.trim() && (
          <div className="p-8 text-center text-xs text-slate-500">
            Start typing an IP, MAC address, switch port, hostname, VLAN ID, or site name.
          </div>
        )}

        {!loading && query.trim() && filtered.length === 0 && (
          <div className="p-8 text-center text-xs text-slate-400">
            No matches found for <span className="font-mono text-slate-200">"{query}"</span>.
          </div>
        )}

        {!loading &&
          filtered.map((hit) => {
            const targetLink =
              hit.category === "cable"
                ? `/q/cable/${hit.id}`
                : hit.device_id
                  ? `/devices/${hit.device_id}`
                  : hit.category === "site"
                    ? `/devices?site_id=${hit.id}`
                    : hit.category === "role"
                      ? `/devices?role_id=${hit.id}`
                      : null;

            return (
              <div
                key={`${hit.category}-${hit.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-800/40"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-slate-700 bg-slate-800/90 px-2 py-0.5 font-mono text-[10px] uppercase text-slate-300">
                      {hit.badge}
                    </span>
                    {targetLink ? (
                      <Link
                        to={targetLink}
                        className="truncate font-mono text-sm font-medium text-cyan-300 hover:underline"
                      >
                        {hit.title}
                      </Link>
                    ) : (
                      <span className="truncate font-mono text-sm font-medium text-slate-100">
                        {hit.title}
                      </span>
                    )}
                    {hit.status && <StatusPill status={hit.status} />}
                  </div>
                  {hit.subtitle && (
                    <div className="mt-1 truncate font-mono text-xs text-slate-400">
                      {hit.subtitle}
                    </div>
                  )}
                </div>

                {targetLink && (
                  <Link
                    to={targetLink}
                    className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300"
                  >
                    Open
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
}
