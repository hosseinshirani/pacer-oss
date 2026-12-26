<div align="center">

# ⚡ Pacer

### Open-Source Network Intelligence, Spatial Topology & 4K NOC Monitoring Studio

[![CI](https://github.com/hosseinshirani/pacer-oss/actions/workflows/ci.yml/badge.svg)](https://github.com/hosseinshirani/pacer-oss/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-06b6d4.svg?style=flat-square)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white)](backend/requirements.txt)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?style=flat-square&logo=fastapi&logoColor=white)](backend/app/main.py)
[![React 18 + TypeScript](https://img.shields.io/badge/React_18-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](frontend/package.json)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-38BDF8?style=flat-square&logo=tailwindcss&logoColor=white)](frontend/tailwind.config.js)
[![NetBox v4.x](https://img.shields.io/badge/Source_of_Truth-NetBox_v4.x-00857D?style=flat-square)](https://netboxlabs.com/)
[![Zabbix 6.4–8.0](https://img.shields.io/badge/Telemetry-Zabbix_6.4--8.0-D40000?style=flat-square&logo=zabbix&logoColor=white)](https://www.zabbix.com/)

**Turn your NetBox inventory and cable graph into a live, interactive NOC operations console.**  
Multi-hop physical path tracing · 1G bottleneck auditing · Pyramid topology · Interactive CAD floor plans · Live Zabbix 4K TV wallboards · Remote Cisco & MikroTik SSH diagnostics · Customizable QR & TSPL2 thermal label printing.

[Quickstart (Docker)](#-option-a-quickstart-with-docker-compose) · [Run Natively](#-option-b-run-natively-windows--linux--macos) · [Modules](#-platform-modules) · [Configuration](#-environment-configuration) · [Legal & Security](#-security-trademarks--legal-notice)

</div>

---

> [!IMPORTANT]
> **NetBox is Required as the Source of Truth.**  
> Pacer is built directly on top of **[NetBox](https://netboxlabs.com/)** (tested with **NetBox v4.x / v4.7+**). It syncs your Sites, Locations, Racks, Devices, Interfaces, IP Addresses, Cables, and Virtual Machines from NetBox into a high-speed local cache. **Zabbix (6.4–8.0)** is optional and powers the live 4K TV Monitoring Studio wallboards.

---

## 🧭 System Architecture

```mermaid
flowchart LR
    subgraph Clients["🖥️ Operators & Displays"]
        Browser["NOC Web Console<br/>(Desktop / Mobile)"]
        TV["4K Lobby TV Wallboard<br/>(Kiosk RBAC)"]
        QR["Mobile QR Scanner<br/>(/q/:device · /q/cable/:id)"]
    end

    subgraph Frontend["🎨 Frontend — React 18 · TypeScript · Tailwind"]
        SPA["Vite SPA + React Flow<br/>+ /api Reverse Proxy"]
    end

    subgraph Backend["⚙️ Backend — FastAPI · SQLAlchemy"]
        API["REST API · RBAC Auth<br/>Sync · Path Trace · Audit<br/>SSH · TSPL2 Labels · Zabbix"]
        DB[("PostgreSQL 16<br/>or SQLite Cache")]
    end

    subgraph Infra["🌐 Network & Monitoring Sources"]
        NetBox["NetBox v4.x API<br/>(Source of Truth)"]
        Zabbix["Zabbix 6.4–8.0<br/>(JSON-RPC Live Telemetry)"]
        Switches["Cisco IOS/IOS-XE &<br/>MikroTik RouterOS (SSH)"]
    end

    Browser --> SPA
    TV --> SPA
    QR --> SPA
    SPA --> API
    API <--> DB
    API <-->|Sync & Approved Write-Back| NetBox
    API <-->|Live Hosts, Alerts & Trends| Zabbix
    API <-->|Remote Ping & Traceroute| Switches

    style Frontend fill:#0f172a,stroke:#06b6d4,color:#e2e8f0
    style Backend fill:#0f172a,stroke:#10b981,color:#e2e8f0
    style Infra fill:#0f172a,stroke:#8b5cf6,color:#e2e8f0
    style Clients fill:#0f172a,stroke:#f59e0b,color:#e2e8f0
```

---

## ✨ Platform Modules

| Module | What It Does | Key Capabilities |
| --- | --- | --- |
| 🔄 **NetBox Sync Engine** | Mirrors NetBox into a fast local query cache | Supports NetBox v1 (`Token`) & v2 (`Bearer`) auth (`auto` detection), sync history logs, and non-destructive schema mapping. |
| 🧵 **Multi-Hop Path Trace** | Traces physical cables end-to-end across your campus | Visualizes every switch port, patch panel, and passthrough hop between any two devices or from an endpoint up to the Core. |
| 🛡️ **Hygiene & 1G Audit Studio** | Finds naming gaps and 100 Mbps bottlenecks | Detects Fast Ethernet IP phone passthrough bottlenecks (`Switch → 100M IPP → PC`), uncabled devices, missing IPs, and pushes human-approved `PATCH` fixes back to NetBox. |
| 🔺 **Pyramid Topology** | Interactive auto-tiered campus network map | React Flow topology automatically arranged from Core/Routers/Firewalls down through Servers/NVRs, Switches, and Endpoints. |
| 🗺️ **Interactive Floor Plans** | Spatial cable topology on your own CAD maps | Upload PNG/JPG/SVG blueprints, draw nested/overlapping room zones mapped to NetBox Locations, auto-place devices, overlay physical cables, and run live reachability sweeps. |
| 📺 **4K TV Monitoring Studio** | Always-on NOC & Lobby wallboards | Connects to Zabbix 6.4–8.0 for live KPI gauges, category walls (CCTVs, Printers, Switches, Servers, NVRs), incident logs, trend sparklines, and floor plan overlays with locked-down `tv_kiosk` accounts. |
| 🩺 **Remote SSH & Bulk Ping** | Live Layer-3 diagnostics from the browser | Run Ping & Traceroute from the Pacer host or remotely via SSH from Cisco IOS/IOS-XE switches & MikroTik RouterOS routers, plus concurrent Bulk Ping sweeps (up to 200 devices) to catch NetBox status drift. |
| 🏷️ **Customizable QR Label Studio** | Print-ready thermal & N-up sheet labels | Presets (`100×60mm` down to `50×30mm`) or custom `W×H mm`, **custom DPI (72–1200)**, drag-and-drop field reordering, Left/Right QR placement, dual-end or single cable flags with fold gap, **Multi-Label N-Up Sheet Grid** (e.g., `300×150mm` 3×2 = 6 labels/sheet), and raw **TSPL2** export. |
| 🔐 **Multi-User RBAC & QR Resolver** | Granular access control + instant mobile lookup | Role presets (`admin`, `operator`, `viewer`, `tv_kiosk`), per-board kiosk scoping, and `/q/:device` + `/q/cable/:id` QR resolution endpoints. |

---

## 🐳 Option A: Quickstart with Docker Compose

> [!TIP]
> Recommended for production NOC deployments. Runs PostgreSQL 16, FastAPI backend, and Nginx-served React frontend in isolated containers.

1. **Clone the repository and create your environment file:**

   ```bash
   git clone https://github.com/hosseinshirani/pacer-oss.git
   cd pacer-oss
   cp .env.example .env
   ```

2. **Edit `.env`** and configure at minimum:
   - `NETBOX_URL` and `NETBOX_API_TOKEN`
   - `POSTGRES_PASSWORD`, `PACER_AUTH_PASSWORD`, and a random `PACER_AUTH_SECRET`
   - *(Optional)* `ZABBIX_URL`, `ZABBIX_API_TOKEN`, and `ORG_NAME`

3. **Build and launch:**

   ```bash
   docker compose up -d --build
   ```

4. **Sign in & run your first sync:**
   - Open `http://localhost:8088`
   - Sign in with `PACER_AUTH_USERNAME` / `PACER_AUTH_PASSWORD`
   - Navigate to **NetBox Sync** → **Test Connection** → **Sync Now**

5. **(Optional) HTTPS Reverse Proxy:** Use [`nginx/pacer.example.conf`](nginx/pacer.example.conf) as a TLS Nginx template.

---

## 💻 Option B: Run Natively (Windows / Linux / macOS)

Pacer runs natively without Docker using **SQLite** (zero database setup) or **PostgreSQL**.

### 1. Start the Backend (Python 3.11+)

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

### 2. Start the Frontend (Node.js 20+)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` (Vite proxies `/api/*` to `http://127.0.0.1:8000` automatically).  
For native production hosting, run `npm run build` and serve `frontend/dist/` behind Nginx or Caddy.

---

## ⚙️ Environment Configuration

| Variable | Default | Required | Description |
| --- | --- | :---: | --- |
| `DATABASE_URL` | PostgreSQL in Docker | Yes | SQLAlchemy URL (`postgresql+psycopg://...` or `sqlite:///./pacer.db`) |
| `NETBOX_URL` | `""` | Yes | Base URL of your NetBox instance (e.g. `http://netbox.example.com`) |
| `NETBOX_API_TOKEN` | `""` | Yes | NetBox API token (read-only is sufficient for sync) |
| `NETBOX_WRITE_TOKEN` | `""` | No | Optional NetBox write token for Audit Studio `PATCH` write-back |
| `NETBOX_AUTH_SCHEME` | `auto` | No | `auto` (detects v1/v2), `Token` (v1), or `Bearer` (v2) |
| `NETBOX_VERIFY_SSL` | `false` | No | Set `true` when NetBox uses a trusted TLS certificate |
| `PACER_AUTH_ENABLED` | `true` | No | Enable built-in multi-user RBAC & session authentication |
| `PACER_AUTH_USERNAME` | `admin` | No | Initial bootstrap administrator username |
| `PACER_AUTH_PASSWORD` | `change_me_...` | Yes | Initial bootstrap administrator password (change immediately) |
| `PACER_AUTH_SECRET` | *(auto-derived)* | Recommended | High-entropy random secret for signing session tokens |
| `PACER_PUBLIC_URL` | `http://localhost:8088` | No | Public base URL embedded inside generated QR codes |
| `ORG_NAME` | `Pacer NOC` | No | Organization branding printed on thermal labels & TV wallboards |
| `ZABBIX_URL` | `""` | No | Zabbix JSON-RPC endpoint (e.g. `http://zabbix.example.com/api_jsonrpc.php`) |
| `ZABBIX_API_TOKEN` | `""` | No | Zabbix API token (read-only host/problem/item access) |
| `NETWORK_SSH_USERNAME` | `""` | No | Optional default SSH username for Cisco/MikroTik diagnostics |
| `NETWORK_SSH_PASSWORD` | `""` | No | Optional default SSH password (or enter per-session in the UI) |
| `PACER_HTTP_PORT` | `8088` | No | Host port exposed by the frontend container |
| `CORS_ORIGINS` | `http://localhost:8088,...` | No | Comma-separated allowed browser origins |

---

## 👥 Built-In RBAC Roles

| Role | Intended Audience | Default Access |
| --- | --- | --- |
| `admin` | Network Architects & IT Leads | Full access including User Management, NetBox Sync, Audit Write-Back, Remote SSH, and TV Studio Editor |
| `operator` | NOC Engineers & Field Techs | Inventory, Path Trace, Topology, Floor Plans, Bulk Ping, Remote SSH, Label Studio, and TV Wallboards |
| `viewer` | Helpdesk & Management | Read-only access to Overview, Devices, Topology, Floor Plans, Search, and TV Wallboards |
| `tv_kiosk` | Lobby / NOC Wallboard Displays | Locked strictly to assigned TV Monitoring Studio board(s) in full-screen kiosk mode |

---

## 🔒 Security, Trademarks & Legal Notice

> [!CAUTION]
> **Production Hardening Checklist:**
> - Always replace default values for `POSTGRES_PASSWORD`, `PACER_AUTH_PASSWORD`, and set a strong random `PACER_AUTH_SECRET` before exposing Pacer beyond `localhost`.
> - Never commit `.env` files, API tokens, SSH credentials, or confidential facility CAD floor plans to version control.
> - Use a **read-only** NetBox API token by default; supply a write token only when intentionally pushing approved hygiene updates.
> - Terminate TLS at your reverse proxy (`nginx/pacer.example.conf`) and restrict `CORS_ORIGINS` to your production hostname.

### Authorized Network Operations
Pacer includes active diagnostic features (ICMP Bulk Ping sweeps, remote Cisco/MikroTik SSH Ping/Traceroute, and optional NetBox write-back). **You must only operate these tools against networks, devices, and inventory systems that you own or have explicit written authorization to administer.** The author and contributors assume no responsibility for unauthorized use, network disruption, or misconfiguration.

### Privacy & Zero Telemetry
Pacer is **100% self-hosted**. It collects **zero telemetry, analytics, or crash reports** and makes no outbound network requests other than to the NetBox, Zabbix, and SSH endpoints you explicitly configure.

### Third-Party Trademarks & Affiliations
**NetBox®** is a registered trademark of NetBox Labs, Inc. **Zabbix®** is a registered trademark of Zabbix LLC. **Cisco®** and **IOS®** are registered trademarks of Cisco Systems, Inc. **MikroTik®** and **RouterOS™** are trademarks of SIA Mikrotīkls. **TSC®** is a trademark of TSC Auto ID Technology Co., Ltd. **React®**, **FastAPI®**, **Docker®**, and **PostgreSQL®** belong to their respective owners.  
Pacer is an independent open-source project and is **not affiliated with, sponsored by, or endorsed by** any of the above organizations.

### Disclaimer of Warranty & Limitation of Liability
This software is provided **"AS IS"**, without warranty of any kind, express or implied, including but not limited to the warranties of merchantability, fitness for a particular purpose, and non-infringement. In no event shall the authors or copyright holders be liable for any claim, damages, data loss, or other liability arising from, out of, or in connection with the software or the use or other dealings in the software.

### License
Licensed under the **MIT License** — Copyright © 2026 **Hossein Shirani**.  
See the full license text in [`LICENSE`](LICENSE).
