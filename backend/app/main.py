import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.routers import (
    audit,
    auth,
    devices,
    floorplans,
    labels,
    monitoring,
    overview,
    path_trace,
    saved_views,
    search,
    sync,
    tools,
    topology,
)
from app.routers.auth import ALL_PERMISSIONS, ensure_bootstrap_admin, verify_session_token

settings = get_settings()

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("pacer")

PUBLIC_API_PATHS = {
    "/api/health",
    "/api/auth/login",
    "/api/auth/config",
}


def _required_permission_for_request(method: str, path: str) -> str | None:
    """Map API endpoints to granular RBAC permissions so tv_kiosk & custom roles are strictly isolated."""
    if path.startswith("/api/auth/"):
        return None
    if path.startswith("/api/users"):
        return "users_admin"
    if path.startswith("/api/monitoring"):
        if method in ("POST", "PUT", "PATCH", "DELETE"):
            return "tv_studio_edit"
        return "tv_studio_view"
    if path.startswith("/api/overview"):
        return "overview"
    if path.startswith("/api/search"):
        return "search"
    if path.startswith("/api/devices"):
        return "devices"
    if path.startswith("/api/topology"):
        return "topology"
    if path.startswith("/api/floorplans"):
        return "floorplans"
    if path.startswith("/api/path-trace"):
        return "path_trace"
    if path.startswith("/api/tools/bulk-ping"):
        return "bulk_ping"
    if path.startswith("/api/tools"):
        return "devices"
    if path.startswith("/api/labels"):
        return "labels"
    if path.startswith("/api/audit/push-netbox"):
        return "netbox_write"
    if path.startswith("/api/audit"):
        return "audit"
    if path.startswith("/api/sync/run"):
        return "netbox_sync"
    if path.startswith("/api/sync"):
        return "overview"
    if path.startswith("/api/saved-views"):
        return "devices"
    return None


@asynccontextmanager
async def lifespan(_: FastAPI):
    logger.info("Initializing Pacer database schema...")
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_bootstrap_admin(db, settings)
    finally:
        db.close()
    logger.info("Pacer backend ready.")
    yield


app = FastAPI(
    title="Pacer — Open-Source Network Intelligence & Monitoring Studio",
    version="3.0.0",
    description="Open-source NetBox v4.7 Network Intelligence, Live Zabbix 4K TV Monitoring Studio, Multi-User RBAC, Remote SSH Diagnostics, Interactive Floor Plans & TSC 100x60mm QR Studio.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def enforce_pacer_auth(request: Request, call_next):
    path = request.url.path
    if (
        request.method == "OPTIONS"
        or not path.startswith("/api/")
        or path in PUBLIC_API_PATHS
    ):
        return await call_next(request)

    if not settings.pacer_auth_enabled:
        request.state.user = "admin"
        request.state.user_role = "admin"
        request.state.permissions = set(ALL_PERMISSIONS)
        request.state.allowed_tv_boards = []
        return await call_next(request)

    auth_header = request.headers.get("Authorization", "")
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if not token:
        token = request.query_params.get("token", "").strip()

    payload = verify_session_token(token, settings)
    if payload is None:
        return JSONResponse(status_code=401, content={"detail": "Authentication required."})

    role = payload.get("role", "viewer")
    perms = set(ALL_PERMISSIONS) if role == "admin" else set(payload.get("perms") or [])
    req_perm = _required_permission_for_request(request.method.upper(), path)
    if req_perm and req_perm not in perms:
        return JSONResponse(
            status_code=403,
            content={"detail": f"Access denied: missing permission '{req_perm}'."},
        )

    request.state.user_id = payload.get("uid")
    request.state.user = payload.get("sub", "admin")
    request.state.user_role = role
    request.state.permissions = perms
    request.state.allowed_tv_boards = list(payload.get("boards") or [])
    return await call_next(request)


app.include_router(auth.router)
app.include_router(auth.users_router)
app.include_router(overview.router)
app.include_router(search.router)
app.include_router(devices.router)
app.include_router(path_trace.router)
app.include_router(sync.router)
app.include_router(tools.router)
app.include_router(topology.router)
app.include_router(labels.router)
app.include_router(audit.router)
app.include_router(floorplans.router)
app.include_router(monitoring.router)
app.include_router(saved_views.router)


@app.get("/api/health", tags=["health"])
def health_check() -> dict:
    db_ok = False
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            db_ok = True
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "service": "pacer-backend",
        "version": "3.0.0",
        "database": "connected" if db_ok else "unreachable",
    }
