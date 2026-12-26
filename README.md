# Pacer — Open-Source Network Intelligence & Monitoring Studio

[![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)](backend/requirements.txt)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)](backend/app/main.py)
[![React + TypeScript](https://img.shields.io/badge/React_18-TypeScript-3178C6?logo=typescript&logoColor=white)](frontend/package.json)
[![NetBox v4.x](https://img.shields.io/badge/Source_of_Truth-NetBox_v4.x-00857d)](https://netboxlabs.com/)

Pacer is an open-source Network Operations Center (NOC) companion built on top of **[NetBox](https://netboxlabs.com/)** as the single Source of Truth. It turns your NetBox inventory and cable graph into an interactive operational workspace — combining multi-hop physical path tracing, 1G bottleneck auditing, pyramid topology mapping, interactive CAD floor plans, live **Zabbix** 4K TV wallboards, remote Cisco/MikroTik SSH diagnostics, and a customizable thermal **QR Label Studio**.

---

## Prerequisites

- **NetBox (Required):** Pacer is designed around NetBox (tested with **NetBox v4.x / v4.7+**) as its Source of Truth for sites, locations, racks, devices, interfaces, IPs, and cables. You need a running NetBox instance and an API token (both v1 `Token` and v2 `Bearer` tokens are supported automatically).
- **Zabbix (Optional):** Zabbix 6.4–8.0 with a JSON-RPC API token for Live 4K TV Monitoring Studio wallboards.
- **Runtime:** Either **Docker & Docker Compose v2+** OR **Python 3.11+ & Node.js 20+** for native execution.

---

## Key Features

- **NetBox v4.7+ Sync Engine:** One-click & scheduled sync of Sites, Locations, Racks, Devices, Interfaces, IP Addresses, Cables, and Virtual Machines into a fast local cache (PostgreSQL or SQLite).
- **Multi-Hop Path Trace & 1G Bottleneck Audit:** Trace physical cable paths end-to-end across switches, patch panels, and daisy-chained IP phones; automatically detect 100 Mbps Fast Ethernet phone passthrough bottlenecks and push human-approved naming/cable fixes back to NetBox.
- **Pyramid Topology Graph:** Interactive React Flow campus topology automatically tiered from Core/Routers down through Servers/NVRs, Distribution/Access Switches, and Endpoints.
- **Interactive Floor Plans & Live Spatial Topology:** Upload PNG/JPG/SVG CAD blueprints, draw nested room/location zones mapped to NetBox Locations, auto-place devices, visualize physical cable overlays, and run live reachability sweeps on the map.
- **Live Zabbix 4K TV Monitoring Studio & Kiosk RBAC:** Build custom 4K UHD wallboards with category cards (CCTVs, Printers, Switches, Servers, NVRs), live trend sparklines, incident logs, and floor plan overlays. Create locked-down `tv_kiosk` accounts restricted to specific wallboards.
- **Remote Cisco & MikroTik SSH Diagnostics:** Run ICMP Ping and Traceroute from the Pacer server or remotely from any Cisco IOS/IOS-XE switch or MikroTik RouterOS device via SSH, plus concurrent Bulk Ping sweeps to detect NetBox status drift.
- **Customizable Thermal QR Label & Cable Flag Studio:** Choose from standard presets (`100×60mm`, `100×80mm`, `80×50mm`, `70×40mm`, `60×30mm`, `50×30mm`) or custom millimeter dimensions at `203` or `300 DPI`, toggle any NetBox data field (Location, IP, Model, Rack, Serial, Asset Tag, Site, Status, custom org header & footer), switch between dual-end or single cable flags with configurable fold gap, and export native **TSPL2** or print directly.

---

## Option A: Quickstart with Docker Compose

1. **Clone and configure `.env`:**

   ```bash
   git clone https://github.com/<your-username>/pacer-oss.git
   cd pacer-oss
   cp .env.example .env
   ```

2. **Edit `.env`** with your NetBox URL, NetBox API token, admin password, and (optionally) Zabbix URL/token.

3. **Build and start the stack:**

   ```bash
   docker compose up -d --build
   ```

4. **Open Pacer** at `http://localhost:8088`, sign in, go to **NetBox Sync**, click **Test Connection**, and then **Sync Now**.

5. **(Optional) HTTPS Reverse Proxy:** Use [`nginx/pacer.example.conf`](nginx/pacer.example.conf) as a TLS Nginx template.

---

## Option B: Run Natively (Windows / Linux / macOS — No Docker)

Pacer's backend works natively with **SQLite** (zero database setup) or **PostgreSQL**.

### 1. Start the Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Linux / macOS:
source .venv/bin/activate
# Windows PowerShell:
# .\.venv\Scripts\Activate.ps1

pip install -r requirements.txt
```

Set environment variables (or place a `.env` file in `backend/`):

```bash
export DATABASE_URL="sqlite:///./pacer.db"
export NETBOX_URL="http://netbox.example.com"
export NETBOX_API_TOKEN="your_netbox_api_token_here"
export PACER_AUTH_PASSWORD="change_me_admin_password"
export PACER_PUBLIC_URL="http://localhost:5173"
export CORS_ORIGINS="http://localhost:5173,http://localhost:8088"

uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Start the Frontend (Vite + React)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` (Vite proxies `/api/*` to `http://127.0.0.1:8000` automatically). For production native builds, run `npm run build` and serve `frontend/dist/` with Nginx or Caddy.

---

## Environment Configuration (`.env`)

| Variable | Default | Description |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL in Docker | SQLAlchemy URL (`postgresql+psycopg://...` or `sqlite:///./pacer.db`) |
| `NETBOX_URL` | *(required)* | Base URL of your NetBox instance (e.g. `http://netbox.example.com`) |
| `NETBOX_API_TOKEN` | *(required)* | NetBox API token (read-only is sufficient for sync) |
| `NETBOX_WRITE_TOKEN` | *(optional)* | Optional NetBox write token for Audit Studio write-back |
| `NETBOX_AUTH_SCHEME` | `auto` | `auto`, `Token` (v1), or `Bearer` (v2) |
| `NETBOX_VERIFY_SSL` | `false` | Set `true` when NetBox uses a trusted TLS certificate |
| `PACER_AUTH_ENABLED` | `true` | Enable built-in multi-user RBAC & session auth |
| `PACER_AUTH_USERNAME` / `PACER_AUTH_PASSWORD` | `admin` / `change_me_...` | Initial bootstrap administrator credentials |
| `PACER_AUTH_SECRET` | *(auto-derived)* | Explicit random secret key for signing session tokens (recommended in production) |
| `PACER_PUBLIC_URL` | `http://localhost:8088` | Public base URL embedded in generated QR codes |
| `ORG_NAME` | `Pacer NOC` | Organization name printed on thermal labels & TV headers |
| `ZABBIX_URL` / `ZABBIX_API_TOKEN` | *(optional)* | Zabbix JSON-RPC endpoint and API token for TV Monitoring Studio |
| `NETWORK_SSH_USERNAME` / `NETWORK_SSH_PASSWORD` | *(optional)* | Default SSH credentials for remote Cisco/MikroTik Ping & Traceroute |
| `PACER_HTTP_PORT` | `8088` | Host port exposed by the frontend container |
| `CORS_ORIGINS` | `http://localhost:8088,http://localhost:5173` | Comma-separated allowed CORS origins |

---

## Architecture Overview

```text
Browser / 4K Lobby TV / Mobile QR Scanner
                 │
                 ▼
   ┌───────────────────────────┐
   │  Frontend (React + Vite)  │  React 18 + TypeScript + Tailwind + React Flow
   │  SPA + /api proxy         │
   └─────────────┬─────────────┘
                 │
                 ▼
   ┌───────────────────────────┐       ┌──────────────────────────┐
   │  Backend (FastAPI)        │──────▶│  PostgreSQL / SQLite     │
   │  Sync, Trace, Audit, SSH, │       │  Inventory Cache, Maps,  │
   │  Labels/TSPL2, Zabbix     │       │  TV Boards, RBAC Users   │
   └──────┬───────────┬────────┘       └──────────────────────────┘
          │           │
          ▼           ▼
    NetBox API    Zabbix JSON-RPC & Cisco/MikroTik SSH
```

---

## Security Best Practices

- Always change `POSTGRES_PASSWORD`, `PACER_AUTH_PASSWORD`, and set a strong random `PACER_AUTH_SECRET` before exposing Pacer beyond `localhost`.
- Never commit `.env` files, real API tokens, or private campus CAD blueprints to version control.
- Use a read-only `NETBOX_API_TOKEN` by default; provide a write token only when intentionally pushing approved hygiene fixes from Audit Studio.
- Terminate TLS at your reverse proxy (see `nginx/pacer.example.conf`) and restrict `CORS_ORIGINS` to your actual Pacer domain.

---

## License

MIT License — Copyright (c) 2026 Hossein Shirani. See [LICENSE](LICENSE) for details.
