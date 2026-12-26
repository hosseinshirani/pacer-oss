"""
Async Zabbix JSON-RPC 2.0 Client for Pacer TV Monitoring Studio.
Fully compatible with Zabbix 6.4 / 7.0 / 8.0+ (Bearer Token auth, selectHostGroups,
no deprecated real_hosts/selectGroups) with legacy Zabbix <=6.2 fallback and
automatic URL path discovery (/api_jsonrpc.php, /zabbix/api_jsonrpc.php, :8080).
"""

from __future__ import annotations

import logging
import time
from typing import Any
from urllib.parse import urlparse

import httpx

from app.config import Settings

logger = logging.getLogger(__name__)

# Short in-memory cache so always-on 100" TV boards stay snappy without hammering Zabbix
_LIVE_CACHE: dict[str, Any] = {"ts": 0.0, "data": None}
_RESOLVED_URL: str | None = None

SEVERITY_LABELS = {
    0: "Not classified",
    1: "Information",
    2: "Warning",
    3: "Average",
    4: "High",
    5: "Disaster",
}

CATEGORY_META = [
    ("cctv", "CCTV Cameras"),
    ("printer", "Printers"),
    ("network", "Switches & Network"),
    ("nvr", "NVRs & Recording"),
    ("server", "Servers & VMs"),
    ("workstation", "PCs & Phones"),
    ("other", "Other Devices"),
]


def classify_zabbix_category(name: str, groups: list[str]) -> str:
    """Classify a Zabbix host into a clean NOC monitoring category for individual wallboard views."""
    hay = f"{name} {' '.join(groups)}".lower()
    if any(k in hay for k in ("nvr", "dvr")):
        return "nvr"
    if any(k in hay for k in ("cctv", "cam", "hikvision", "dahua", "ipcam")):
        return "cctv"
    if any(k in hay for k in ("print", "prt", "hp laser", "canon", "ricoh", "kyocera", "xerox", "brother", "sharp", "tsc", "plotter", "copier")):
        return "printer"
    if any(k in hay for k in ("switch", "sw-", "router", "mikrotik", "cisco", "firewall", "forti", "radio", "ubiquiti", "unifi", "ap-", "wifi", "wireless", "core")):
        return "network"
    if any(k in hay for k in ("server", "srv", "esxi", "vcenter", "vm-", "linux", "windows server", "zabbix", "netbox", "pacer", "issabel", "pbx", "nas", "storage", "sql", "domain", "dc-", "proliant", "ups")):
        return "server"
    if any(k in hay for k in ("pc", "workstation", "laptop", "ipp", "phone", "voip", "desktop", "endpoint")):
        return "workstation"
    return "other"


class ZabbixClientError(RuntimeError):
    pass


class ZabbixClient:
    def __init__(self, settings: Settings, url_override: str = "", token_override: str = ""):
        self.settings = settings
        self.raw_url = (url_override or settings.zabbix_url or "").strip()
        self.token = (token_override or settings.zabbix_api_token or "").strip()
        self.timeout = httpx.Timeout(settings.zabbix_timeout_seconds)

    def _candidate_urls(self) -> list[str]:
        if not self.raw_url:
            return []
        cands: list[str] = []
        if _RESOLVED_URL and _RESOLVED_URL.startswith(self.raw_url.split("/")[0]):
            cands.append(_RESOLVED_URL)
        base = self.raw_url.rstrip("/")
        if base.endswith("api_jsonrpc.php"):
            cands.append(base)
            parsed = urlparse(base)
            host_only = parsed.hostname or ""
            origin = f"{parsed.scheme}://{parsed.netloc}"
            cands.extend(
                [
                    f"{origin}/api_jsonrpc.php",
                    f"{origin}/zabbix/api_jsonrpc.php",
                ]
            )
            if host_only and parsed.port is None:
                cands.extend(
                    [
                        f"{parsed.scheme}://{host_only}:8080/api_jsonrpc.php",
                        f"{parsed.scheme}://{host_only}:8080/zabbix/api_jsonrpc.php",
                    ]
                )
        else:
            cands.extend(
                [
                    f"{base}/api_jsonrpc.php",
                    f"{base}/zabbix/api_jsonrpc.php",
                ]
            )
        return list(dict.fromkeys(cands))

    async def rpc(self, method: str, params: Any = None, auth_required: bool = True) -> Any:
        global _RESOLVED_URL
        urls = self._candidate_urls()
        if not urls:
            raise ZabbixClientError("ZABBIX_URL is not configured.")
        if auth_required and not self.token:
            raise ZabbixClientError("ZABBIX_API_TOKEN is not configured.")

        last_err: str = "Unable to reach Zabbix API."
        async with httpx.AsyncClient(verify=self.settings.zabbix_verify_ssl, timeout=self.timeout) as client:
            for url in urls:
                payload: dict[str, Any] = {
                    "jsonrpc": "2.0",
                    "method": method,
                    "params": params if params is not None else {},
                    "id": 1,
                }
                headers = {"Content-Type": "application/json-rpc"}
                if auth_required:
                    headers["Authorization"] = f"Bearer {self.token}"

                try:
                    resp = await client.post(url, json=payload, headers=headers)
                    if resp.status_code == 404:
                        last_err = f"404 Not Found at {url}"
                        continue
                    resp.raise_for_status()
                    data = resp.json()
                except Exception as exc:
                    last_err = f"{url}: {exc}"
                    continue

                # Legacy Zabbix <= 6.2 fallback if Bearer header rejected
                if "error" in data and auth_required:
                    err_msg = str(data["error"].get("data") or data["error"].get("message") or "")
                    if "not authorized" in err_msg.lower() or "authorization" in err_msg.lower():
                        payload["auth"] = self.token
                        headers.pop("Authorization", None)
                        try:
                            resp2 = await client.post(url, json=payload, headers=headers)
                            resp2.raise_for_status()
                            data = resp2.json()
                        except Exception as exc:
                            last_err = f"{url} (legacy auth): {exc}"
                            continue

                if "error" in data:
                    err = data["error"]
                    raise ZabbixClientError(f"Zabbix {method} error: {err.get('message')} — {err.get('data')}")

                _RESOLVED_URL = url
                return data.get("result")

        raise ZabbixClientError(last_err)

    async def test_connection(self) -> dict[str, Any]:
        t0 = time.perf_counter()
        version = await self.rpc("apiinfo.version", params=[], auth_required=False)
        hosts = await self.rpc("host.get", params={"countOutput": True})
        problems = await self.rpc("problem.get", params={"countOutput": True})
        return {
            "reachable": True,
            "url": _RESOLVED_URL or self.raw_url,
            "version": str(version),
            "host_count": int(hosts or 0),
            "problem_count": int(problems or 0),
            "latency_ms": int((time.perf_counter() - t0) * 1000),
        }

    async def search_items(self, host_ids: list[str] | None = None, search_text: str = "", limit: int = 80) -> list[dict[str, Any]]:
        params: dict[str, Any] = {
            "output": ["itemid", "hostid", "name", "key_", "lastvalue", "lastclock", "units", "value_type"],
            "selectHosts": ["hostid", "host", "name"],
            "filter": {"status": "0"},
            "sortfield": "name",
            "limit": limit,
        }
        if host_ids:
            params["hostids"] = host_ids
        if search_text.strip():
            params["search"] = {"name": search_text.strip(), "key_": search_text.strip()}
            params["searchByAny"] = True
        items = await self.rpc("item.get", params=params)
        out: list[dict[str, Any]] = []
        for it in items or []:
            h_list = it.get("hosts") or []
            host_name = h_list[0].get("name") or h_list[0].get("host") if h_list else ""
            out.append(
                {
                    "itemid": str(it.get("itemid", "")),
                    "hostid": str(it.get("hostid", "")),
                    "host_name": host_name,
                    "name": it.get("name", ""),
                    "key": it.get("key_", ""),
                    "lastvalue": it.get("lastvalue", ""),
                    "units": it.get("units", ""),
                    "lastclock": int(it.get("lastclock") or 0),
                }
            )
        return out

    async def get_live_snapshot(self, force: bool = False) -> dict[str, Any]:
        now = time.time()
        if not force and _LIVE_CACHE["data"] is not None and (now - _LIVE_CACHE["ts"]) < 8.0:
            return _LIVE_CACHE["data"]

        # 1. Fetch Host Groups (Zabbix 7/8 removed `real_hosts` — omit it for universal v5–v8 support)
        groups_raw = await self.rpc(
            "hostgroup.get",
            params={"output": ["groupid", "name"], "sortfield": "name"},
        )

        # 2. Fetch Monitored Hosts (Zabbix 7/8 uses `selectHostGroups`; fallback to `selectGroups` for <=6.0)
        try:
            hosts_raw = await self.rpc(
                "host.get",
                params={
                    "output": ["hostid", "host", "name", "status", "active_available"],
                    "selectInterfaces": ["ip", "type", "available", "error", "main"],
                    "selectHostGroups": ["groupid", "name"],
                    "filter": {"status": "0"},
                    "sortfield": "name",
                },
            )
        except ZabbixClientError:
            hosts_raw = await self.rpc(
                "host.get",
                params={
                    "output": ["hostid", "host", "name", "status"],
                    "selectInterfaces": ["ip", "type", "available", "error", "main"],
                    "selectGroups": ["groupid", "name"],
                    "filter": {"status": "0"},
                    "sortfield": "name",
                },
            )

        # 3. Fetch Active Problems (up to 250 so high-alert environments show full severity stats)
        problems_raw = await self.rpc(
            "problem.get",
            params={
                "output": ["eventid", "objectid", "clock", "name", "severity", "acknowledged"],
                "recent": False,
                "sortfield": ["eventid"],
                "sortorder": "DESC",
                "limit": 250,
            },
        )

        # 4. Fetch Recent Incident Log (both active + recently resolved trigger events)
        incidents_raw: list[dict[str, Any]] = []
        try:
            incidents_raw = await self.rpc(
                "event.get",
                params={
                    "output": ["eventid", "objectid", "clock", "name", "severity", "acknowledged", "r_eventid", "value"],
                    "source": 0,
                    "object": 0,
                    "value": 1,
                    "selectHosts": ["hostid", "name", "host"],
                    "sortfield": ["clock", "eventid"],
                    "sortorder": "DESC",
                    "limit": 80,
                },
            ) or []
        except ZabbixClientError as exc:
            logger.warning("Zabbix event.get incident log unavailable: %s", exc)

        # Look up recovery timestamps for resolved incidents
        recovery_ids = list({str(e.get("r_eventid")) for e in incidents_raw if e.get("r_eventid") and str(e.get("r_eventid")) != "0"})
        recovery_clock_map: dict[str, int] = {}
        if recovery_ids:
            try:
                rec_events = await self.rpc(
                    "event.get",
                    params={"eventids": recovery_ids, "output": ["eventid", "clock"]},
                )
                for re_ev in rec_events or []:
                    recovery_clock_map[str(re_ev.get("eventid", ""))] = int(re_ev.get("clock") or 0)
            except ZabbixClientError:
                pass

        # Resolve trigger -> host for active problems
        trigger_ids = list({str(p.get("objectid")) for p in (problems_raw or []) if p.get("objectid")})
        trigger_host_map: dict[str, tuple[str, str]] = {}
        if trigger_ids:
            triggers = await self.rpc(
                "trigger.get",
                params={
                    "triggerids": trigger_ids,
                    "output": ["triggerid"],
                    "selectHosts": ["hostid", "name", "host"],
                },
            )
            for tr in triggers or []:
                h_list = tr.get("hosts") or []
                if h_list:
                    trigger_host_map[str(tr["triggerid"])] = (
                        str(h_list[0].get("hostid", "")),
                        h_list[0].get("name") or h_list[0].get("host") or "",
                    )

        # 5. Fetch key telemetry items (ICMP, CPU, RAM, Uptime, Network, Printer toner/status)
        metric_items: list[dict[str, Any]] = []
        try:
            metric_items = await self.rpc(
                "item.get",
                params={
                    "output": ["itemid", "hostid", "name", "key_", "lastvalue", "units", "lastclock"],
                    "filter": {"status": "0"},
                    "search": {
                        "key_": [
                            "icmpping",
                            "icmppingsec",
                            "icmppingloss",
                            "system.cpu.util",
                            "vm.memory.utilization",
                            "system.uptime",
                            "net.if.in",
                            "net.if.out",
                            "vmware.hv.cpu",
                            "vmware.vm.cpu",
                            "hrProcessorLoad",
                        ]
                    },
                    "searchByAny": True,
                    "limit": 4000,
                },
            ) or []
        except ZabbixClientError as exc:
            logger.warning("Zabbix item.get metrics fallback: %s", exc)

        metrics_by_host: dict[str, dict[str, Any]] = {}
        for it in metric_items:
            hid = str(it.get("hostid", ""))
            key = (it.get("key_") or "").lower()
            val_str = str(it.get("lastvalue") or "").strip()
            try:
                num = float(val_str)
            except ValueError:
                continue
            bucket = metrics_by_host.setdefault(hid, {})
            if key == "icmpping" or key.startswith("icmpping["):
                bucket["icmpping"] = int(round(num))
            elif key == "icmppingsec" or key.startswith("icmppingsec["):
                bucket["ping_ms"] = round(num * 1000.0, 2)
            elif key == "icmppingloss" or key.startswith("icmppingloss["):
                bucket["loss_pct"] = round(num, 1)
            elif ("system.cpu.util" in key or "hrprocessorload" in key) and "cpu_pct" not in bucket:
                bucket["cpu_pct"] = round(num, 1)
            elif "vm.memory.utilization" in key and "mem_pct" not in bucket:
                bucket["mem_pct"] = round(num, 1)
            elif key == "system.uptime" or key.startswith("system.uptime["):
                bucket["uptime_sec"] = int(num)
            elif key.startswith("net.if.in"):
                bucket["net_in_bps"] = max(bucket.get("net_in_bps", 0.0), num)
            elif key.startswith("net.if.out"):
                bucket["net_out_bps"] = max(bucket.get("net_out_bps", 0.0), num)

        # Build problems list first so each host knows its live alert count & max severity
        problems_out: list[dict[str, Any]] = []
        severity_counts = {0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
        host_problem_counts: dict[str, int] = {}
        host_max_sev: dict[str, int] = {}
        now_int = int(now)

        for p in problems_raw or []:
            sev = int(p.get("severity") or 0)
            severity_counts[sev] = severity_counts.get(sev, 0) + 1
            tid = str(p.get("objectid", ""))
            hid, hname = trigger_host_map.get(tid, ("", "Unknown Host"))
            if hid:
                host_problem_counts[hid] = host_problem_counts.get(hid, 0) + 1
                host_max_sev[hid] = max(host_max_sev.get(hid, 0), sev)
            clock = int(p.get("clock") or now_int)
            problems_out.append(
                {
                    "eventid": str(p.get("eventid", "")),
                    "hostid": hid,
                    "host_name": hname,
                    "name": p.get("name", ""),
                    "severity": sev,
                    "severity_label": SEVERITY_LABELS.get(sev, "Unknown"),
                    "acknowledged": str(p.get("acknowledged", "0")) == "1",
                    "clock": clock,
                    "age_sec": max(0, now_int - clock),
                }
            )
        problems_out.sort(key=lambda x: (-x["severity"], -x["clock"]))

        # Build live incident log (active + recently resolved)
        incidents_out: list[dict[str, Any]] = []
        for ev in incidents_raw:
            sev = int(ev.get("severity") or 0)
            clock = int(ev.get("clock") or now_int)
            r_evid = str(ev.get("r_eventid") or "0")
            resolved = r_evid != "0"
            r_clock = recovery_clock_map.get(r_evid, 0) if resolved else 0
            dur = max(0, (r_clock - clock) if (resolved and r_clock >= clock) else (now_int - clock))
            h_list = ev.get("hosts") or []
            if h_list:
                hid = str(h_list[0].get("hostid", ""))
                hname = h_list[0].get("name") or h_list[0].get("host") or "Unknown Host"
            else:
                hid, hname = trigger_host_map.get(str(ev.get("objectid", "")), ("", "Unknown Host"))
            incidents_out.append(
                {
                    "eventid": str(ev.get("eventid", "")),
                    "hostid": hid,
                    "host_name": hname,
                    "name": ev.get("name", ""),
                    "severity": sev,
                    "severity_label": SEVERITY_LABELS.get(sev, "Unknown"),
                    "status": "resolved" if resolved else "problem",
                    "acknowledged": str(ev.get("acknowledged", "0")) == "1",
                    "clock": clock,
                    "resolved_clock": r_clock if resolved else None,
                    "duration_sec": dur,
                    "age_sec": max(0, now_int - clock),
                }
            )

        # Build host list with live status + category + active alert count
        hosts_out: list[dict[str, Any]] = []
        up_count = 0
        down_count = 0
        unknown_count = 0
        cat_stats: dict[str, dict[str, Any]] = {
            cid: {"id": cid, "label": clbl, "total": 0, "up": 0, "down": 0, "unknown": 0, "problems": 0}
            for cid, clbl in CATEGORY_META
        }

        for h in hosts_raw or []:
            hid = str(h.get("hostid", ""))
            ifaces = h.get("interfaces") or []
            main_if = next((i for i in ifaces if str(i.get("main")) == "1"), ifaces[0] if ifaces else {})
            ip = main_if.get("ip", "")
            avail_vals = [str(i.get("available", "0")) for i in ifaces]
            if str(h.get("active_available", "0")) == "1":
                avail_vals.append("1")

            hm = metrics_by_host.get(hid, {})
            # Determine live state: ICMP ping wins if available, else interface availability (1=up, 2=down)
            if "icmpping" in hm:
                state = "up" if hm["icmpping"] == 1 else "down"
            elif "2" in avail_vals and "1" not in avail_vals:
                state = "down"
            elif "1" in avail_vals:
                state = "up"
            else:
                state = "unknown"

            if state == "up":
                up_count += 1
            elif state == "down":
                down_count += 1
            else:
                unknown_count += 1

            raw_groups = h.get("hostgroups") or h.get("groups") or []
            group_names = [g.get("name", "") for g in raw_groups if g.get("name")]
            hname = h.get("name") or h.get("host") or f"Host-{hid}"
            category = classify_zabbix_category(hname, group_names)
            prob_cnt = host_problem_counts.get(hid, 0)

            cs = cat_stats[category]
            cs["total"] += 1
            cs[state] += 1
            cs["problems"] += prob_cnt

            hosts_out.append(
                {
                    "hostid": hid,
                    "name": hname,
                    "ip": ip,
                    "state": state,
                    "category": category,
                    "groups": group_names,
                    "problem_count": prob_cnt,
                    "max_severity": host_max_sev.get(hid, 0),
                    "ping_ms": hm.get("ping_ms"),
                    "loss_pct": hm.get("loss_pct"),
                    "cpu_pct": hm.get("cpu_pct"),
                    "mem_pct": hm.get("mem_pct"),
                    "uptime_sec": hm.get("uptime_sec"),
                    "net_in_mbps": round(hm["net_in_bps"] / 1_000_000.0, 2) if "net_in_bps" in hm else None,
                    "net_out_mbps": round(hm["net_out_bps"] / 1_000_000.0, 2) if "net_out_bps" in hm else None,
                    "error": main_if.get("error", ""),
                }
            )

        # Keep only hostgroups that actually have at least one monitored host
        active_group_names = {g for h in hosts_out for g in h["groups"]}
        filtered_groups = [
            {"groupid": str(g["groupid"]), "name": g["name"]}
            for g in (groups_raw or [])
            if g.get("name") in active_group_names
        ]

        total_hosts = len(hosts_out)
        health_pct = round((up_count / total_hosts) * 100.0, 1) if total_hosts > 0 else 100.0

        snapshot = {
            "connected": True,
            "url": _RESOLVED_URL or self.raw_url,
            "fetched_at": int(now),
            "summary": {
                "total_hosts": total_hosts,
                "hosts_up": up_count,
                "hosts_down": down_count,
                "hosts_unknown": unknown_count,
                "health_pct": health_pct,
                "active_problems": len(problems_out),
                "critical_problems": severity_counts[5] + severity_counts[4],
                "severity_counts": severity_counts,
            },
            "categories": [c for c in cat_stats.values() if c["total"] > 0],
            "groups": filtered_groups,
            "hosts": hosts_out,
            "problems": problems_out,
            "incidents": incidents_out,
        }
        _LIVE_CACHE["ts"] = now
        _LIVE_CACHE["data"] = snapshot
        return snapshot
