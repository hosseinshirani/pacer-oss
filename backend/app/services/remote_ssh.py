"""
Remote SSH Ping & Traceroute execution on Cisco IOS / IOS-XE switches and MikroTik RouterOS.
"""

from __future__ import annotations

import asyncio
import re
import time
from typing import Literal

import paramiko

VendorKind = Literal["cisco", "mikrotik"]
IFACE_RE = re.compile(r"^[A-Za-z0-9./:_-]{1,64}$")


def detect_network_vendor(
    manufacturer: str,
    model: str,
    platform: str,
    role: str,
    name: str,
) -> VendorKind:
    hay = f"{manufacturer} {model} {platform} {role} {name}".lower()
    if any(k in hay for k in ("mikrotik", "routeros", "rb911", "rbcap", "metal", "routerboard", "ccr", "crs")):
        return "mikrotik"
    return "cisco"


def sanitize_interface(iface: str | None) -> str:
    if not iface or not iface.strip():
        return ""
    val = iface.strip()
    if not IFACE_RE.match(val):
        raise ValueError(f"Invalid source interface name: {val}")
    return val


def _connect_ssh(host: str, port: int, username: str, password: str, timeout: int) -> paramiko.SSHClient:
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    # Modern paramiko works out-of-the-box for RouterOS & IOS-XE; older Catalyst 2960S
    # sometimes negotiates ssh-rsa/diffie-hellman-group14-sha1, so try standard first then fallback.
    try:
        client.connect(
            hostname=host,
            port=port,
            username=username,
            password=password,
            timeout=timeout,
            look_for_keys=False,
            allow_agent=False,
            banner_timeout=timeout,
            auth_timeout=timeout,
        )
        return client
    except paramiko.SSHException:
        client.connect(
            hostname=host,
            port=port,
            username=username,
            password=password,
            timeout=timeout,
            look_for_keys=False,
            allow_agent=False,
            banner_timeout=timeout,
            auth_timeout=timeout,
            disabled_algorithms={"pubkeys": ["rsa-sha2-512", "rsa-sha2-256"]},
        )
        return client


def _run_mikrotik_sync(
    host: str,
    port: int,
    username: str,
    password: str,
    timeout: int,
    command: str,
) -> str:
    client = _connect_ssh(host, port, username, password, timeout)
    try:
        _, stdout, stderr = client.exec_command(command, timeout=max(timeout + 20, 40))
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        return (out + ("\n" + err if err.strip() else "")).strip()
    finally:
        client.close()


def _read_until_prompt(channel: paramiko.Channel, max_wait: float) -> str:
    buf = ""
    deadline = time.monotonic() + max_wait
    idle_since = time.monotonic()
    while time.monotonic() < deadline:
        if channel.recv_ready():
            chunk = channel.recv(65535).decode("utf-8", errors="replace")
            buf += chunk
            idle_since = time.monotonic()
            # Stop early when Cisco prompt returns cleanly after command output
            trimmed = buf.rstrip()
            if trimmed.endswith(("#", ">")) and ("\n" in trimmed):
                # Give tiny grace window for any trailing bytes
                time.sleep(0.18)
                if not channel.recv_ready():
                    break
        else:
            if time.monotonic() - idle_since > 2.5 and buf.rstrip().endswith(("#", ">")):
                break
            time.sleep(0.12)
    return buf


def _run_cisco_sync(
    host: str,
    port: int,
    username: str,
    password: str,
    enable_password: str,
    timeout: int,
    command: str,
    max_exec_wait: float = 35.0,
) -> str:
    client = _connect_ssh(host, port, username, password, timeout)
    try:
        chan = client.invoke_shell(width=200, height=50)
        chan.settimeout(timeout)
        initial = _read_until_prompt(chan, max_wait=6.0)

        # Enter privileged EXEC if dropped into user mode '>' and enable password provided
        if initial.rstrip().endswith(">") and enable_password:
            chan.send("enable\n")
            time.sleep(0.35)
            pw_prompt = _read_until_prompt(chan, max_wait=3.0)
            if "password" in pw_prompt.lower():
                chan.send(f"{enable_password}\n")
                _read_until_prompt(chan, max_wait=3.0)

        chan.send("terminal length 0\n")
        _read_until_prompt(chan, max_wait=3.0)

        chan.send(f"{command}\n")
        raw = _read_until_prompt(chan, max_wait=max_exec_wait)

        # Clean echoed command & trailing prompt line
        lines = [ln.rstrip("\r") for ln in raw.splitlines()]
        if lines and command.strip() in lines[0]:
            lines = lines[1:]
        if lines and re.match(r"^[A-Za-z0-9._-]+(?:\([^)]+\))?[#>]\s*$", lines[-1].strip()):
            lines = lines[:-1]
        return "\n".join(lines).strip()
    finally:
        client.close()


def _parse_cisco_ping(raw: str) -> tuple[bool, float | None, dict | None]:
    # Example: Success rate is 100 percent (4/4), round-trip min/avg/max = 1/1/4 ms
    m_rate = re.search(r"Success rate is (\d+) percent \((\d+)/(\d+)\)", raw)
    reachable = False
    loss_pct: float | None = None
    if m_rate:
        pct = int(m_rate.group(1))
        sent = int(m_rate.group(3))
        recv = int(m_rate.group(2))
        reachable = recv > 0
        loss_pct = round(100.0 - (recv / sent * 100.0), 1) if sent > 0 else float(100 - pct)

    m_rtt = re.search(r"round-trip min/avg/max = ([\d.]+)/([\d.]+)/([\d.]+)\s*ms", raw)
    rtt = (
        {
            "min": float(m_rtt.group(1)),
            "avg": float(m_rtt.group(2)),
            "max": float(m_rtt.group(3)),
        }
        if m_rtt
        else None
    )
    return reachable, loss_pct, rtt


def _parse_mikrotik_ping(raw: str) -> tuple[bool, float | None, dict | None]:
    # Example: sent=4 received=4 packet-loss=0% min-rtt=1ms avg-rtt=2ms max-rtt=3ms
    m_sent = re.search(r"sent=(\d+)\s+received=(\d+)\s+packet-loss=(\d+)%", raw)
    reachable = False
    loss_pct: float | None = None
    if m_sent:
        recv = int(m_sent.group(2))
        reachable = recv > 0
        loss_pct = float(m_sent.group(3))

    def _ms(val: str) -> float:
        # RouterOS may print "580us" or "1ms200us" or "2ms"
        ms_m = re.search(r"(\d+)ms", val)
        us_m = re.search(r"(\d+)us", val)
        total = (float(ms_m.group(1)) if ms_m else 0.0) + (float(us_m.group(1)) / 1000.0 if us_m else 0.0)
        return round(total, 2)

    m_rtt = re.search(r"min-rtt=([0-9a-z]+)\s+avg-rtt=([0-9a-z]+)\s+max-rtt=([0-9a-z]+)", raw)
    rtt = (
        {
            "min": _ms(m_rtt.group(1)),
            "avg": _ms(m_rtt.group(2)),
            "max": _ms(m_rtt.group(3)),
        }
        if m_rtt
        else None
    )
    return reachable, loss_pct, rtt


async def remote_ping(
    source_name: str,
    source_ip: str,
    vendor: VendorKind,
    target: str,
    count: int,
    source_interface: str,
    username: str,
    password: str,
    enable_password: str,
    port: int,
    timeout: int,
) -> dict:
    clean_if = sanitize_interface(source_interface)
    if vendor == "mikrotik":
        if_part = f" interface={clean_if}" if clean_if else ""
        cmd = f"/ping address={target} count={count}{if_part}"
        raw = await asyncio.to_thread(_run_mikrotik_sync, source_ip, port, username, password, timeout, cmd)
        reachable, loss_pct, rtt = _parse_mikrotik_ping(raw)
    else:
        src_part = f" source {clean_if}" if clean_if else ""
        cmd = f"ping {target} repeat {count}{src_part}"
        raw = await asyncio.to_thread(
            _run_cisco_sync, source_ip, port, username, password, enable_password, timeout, cmd, float(count * 3 + 12)
        )
        reachable, loss_pct, rtt = _parse_cisco_ping(raw)

    return {
        "target": target,
        "source": f"{source_name} ({source_ip})",
        "vendor": vendor,
        "command": cmd,
        "reachable": reachable,
        "packet_loss_pct": loss_pct,
        "rtt_ms": rtt,
        "raw_output": raw or "(No output returned from remote device)",
    }


async def remote_traceroute(
    source_name: str,
    source_ip: str,
    vendor: VendorKind,
    target: str,
    max_hops: int,
    source_interface: str,
    username: str,
    password: str,
    enable_password: str,
    port: int,
    timeout: int,
) -> dict:
    clean_if = sanitize_interface(source_interface)
    if vendor == "mikrotik":
        if_part = f" interface={clean_if}" if clean_if else ""
        cmd = f"/tool traceroute address={target} count=1 max-hops={max_hops}{if_part}"
        raw = await asyncio.to_thread(_run_mikrotik_sync, source_ip, port, username, password, timeout, cmd)
    else:
        src_part = f" source {clean_if}" if clean_if else ""
        cmd = f"traceroute {target} numeric timeout 2 ttl 1 {max_hops}{src_part}"
        raw = await asyncio.to_thread(
            _run_cisco_sync, source_ip, port, username, password, enable_password, timeout, cmd, 45.0
        )

    return {
        "target": target,
        "source": f"{source_name} ({source_ip})",
        "vendor": vendor,
        "command": cmd,
        "success": bool(raw and "invalid" not in raw.lower()),
        "raw_output": raw or "(No output returned from remote device)",
    }
