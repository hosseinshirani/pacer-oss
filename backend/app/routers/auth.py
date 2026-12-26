import base64
from datetime import datetime, timezone
import hashlib
import hmac
import json
import os
import time

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import PacerUser

router = APIRouter(prefix="/api/auth", tags=["auth"])
users_router = APIRouter(prefix="/api/users", tags=["users"])

ALL_PERMISSIONS = [
    "overview",
    "search",
    "devices",
    "topology",
    "floorplans",
    "path_trace",
    "bulk_ping",
    "remote_ssh",
    "labels",
    "audit",
    "netbox_write",
    "netbox_sync",
    "tv_studio_view",
    "tv_studio_edit",
    "users_admin",
]

ROLE_DEFAULT_PERMISSIONS: dict[str, list[str]] = {
    "admin": list(ALL_PERMISSIONS),
    "operator": [
        "overview",
        "search",
        "devices",
        "topology",
        "floorplans",
        "path_trace",
        "bulk_ping",
        "remote_ssh",
        "labels",
        "audit",
        "netbox_sync",
        "tv_studio_view",
        "tv_studio_edit",
    ],
    "viewer": [
        "overview",
        "search",
        "devices",
        "topology",
        "floorplans",
        "path_trace",
        "tv_studio_view",
    ],
    "tv_kiosk": [
        "tv_studio_view",
    ],
}


class LoginRequest(BaseModel):
    username: str
    password: str


class UserCreateRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=80)
    display_name: str = ""
    password: str = Field(..., min_length=4, max_length=128)
    role: str = "viewer"  # admin | operator | viewer | tv_kiosk
    is_active: bool = True
    permissions: list[str] | None = None
    allowed_tv_boards: list[int] = Field(default_factory=list)
    default_route: str = ""


class UserUpdateRequest(BaseModel):
    display_name: str | None = None
    password: str | None = None
    role: str | None = None
    is_active: bool | None = None
    permissions: list[str] | None = None
    allowed_tv_boards: list[int] | None = None
    default_route: str | None = None


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return f"pbkdf2_sha256$120000${base64.b64encode(salt).decode('ascii')}${base64.b64encode(dk).decode('ascii')}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, iters_s, salt_b64, dk_b64 = stored.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(dk_b64)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, int(iters_s))
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def ensure_bootstrap_admin(db: Session, settings: Settings) -> None:
    """Create initial admin account from .env if pacer_users table is empty."""
    admin_user = settings.pacer_auth_username.strip() or "admin"
    existing = db.scalar(select(PacerUser).where(PacerUser.username == admin_user))
    if existing is not None:
        return
    # Only bootstrap if no admin exists yet
    any_admin = db.scalar(select(PacerUser).where(PacerUser.role == "admin"))
    if any_admin is not None:
        return
    db.add(
        PacerUser(
            username=admin_user,
            display_name="Administrator",
            password_hash=hash_password(settings.pacer_auth_password),
            role="admin",
            is_active=True,
            permissions=list(ALL_PERMISSIONS),
            allowed_tv_boards=[],
            default_route="/",
        )
    )
    db.commit()


def create_session_token(user: PacerUser, settings: Settings) -> tuple[str, int]:
    exp = int(time.time()) + int(settings.pacer_session_ttl_hours * 3600)
    perms = list(ALL_PERMISSIONS) if user.role == "admin" else list(user.permissions or [])
    payload = {
        "uid": user.id,
        "sub": user.username,
        "name": user.display_name or user.username,
        "role": user.role,
        "perms": perms,
        "boards": list(user.allowed_tv_boards or []),
        "home": user.default_route or ("/tv-studio?kiosk=1" if user.role == "tv_kiosk" else "/"),
        "exp": exp,
    }
    body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(settings.signing_secret.encode("utf-8"), body.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{body}.{sig}", exp


def verify_session_token(token: str, settings: Settings) -> dict | None:
    if not token or "." not in token:
        return None
    body, sig = token.rsplit(".", 1)
    expected = hmac.new(settings.signing_secret.encode("utf-8"), body.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    pad = "=" * (-len(body) % 4)
    try:
        payload = json.loads(base64.urlsafe_b64decode(body + pad).decode("utf-8"))
    except Exception:
        return None
    if int(payload.get("exp", 0)) < int(time.time()):
        return None
    return payload


def _serialize_user(u: PacerUser) -> dict:
    return {
        "id": u.id,
        "username": u.username,
        "display_name": u.display_name,
        "role": u.role,
        "is_active": u.is_active,
        "permissions": list(ALL_PERMISSIONS) if u.role == "admin" else list(u.permissions or []),
        "allowed_tv_boards": list(u.allowed_tv_boards or []),
        "default_route": u.default_route or ("/tv-studio?kiosk=1" if u.role == "tv_kiosk" else "/"),
        "created_at": u.created_at,
        "last_login_at": u.last_login_at,
    }


@router.get("/config")
def auth_config(settings: Settings = Depends(get_settings)) -> dict:
    return {
        "auth_enabled": settings.pacer_auth_enabled,
        "public_url": settings.public_base_url,
        "write_token_configured": bool(settings.netbox_write_token.strip()),
        "zabbix_configured": bool(settings.zabbix_url.strip() and settings.zabbix_api_token.strip()),
        "all_permissions": ALL_PERMISSIONS,
        "role_presets": ROLE_DEFAULT_PERMISSIONS,
    }


@router.post("/login")
def login(
    req: LoginRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    ensure_bootstrap_admin(db, settings)
    uname = req.username.strip()
    user = db.scalar(select(PacerUser).where(PacerUser.username == uname))

    if not settings.pacer_auth_enabled:
        if user is None:
            user = db.scalar(select(PacerUser).order_by(PacerUser.id))
        if user is None:
            raise HTTPException(status_code=500, detail="No user available.")
        token, exp = create_session_token(user, settings)
        return {"token": token, "expires_at": exp, "user": _serialize_user(user), "username": user.username}

    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    pw_ok = verify_password(req.password, user.password_hash)
    # Also allow .env admin password fallback if user changed .env password after first bootstrap
    if not pw_ok and user.username == settings.pacer_auth_username.strip() and hmac.compare_digest(req.password, settings.pacer_auth_password):
        user.password_hash = hash_password(req.password)
        pw_ok = True

    if not pw_ok:
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    token, exp = create_session_token(user, settings)
    return {
        "token": token,
        "username": user.username,
        "expires_at": exp,
        "user": _serialize_user(user),
    }


@router.get("/me")
def get_me(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    ensure_bootstrap_admin(db, settings)
    if not settings.pacer_auth_enabled:
        admin = db.scalar(select(PacerUser).order_by(PacerUser.id))
        return {
            "authenticated": True,
            "auth_enabled": False,
            "username": admin.username if admin else "admin",
            "user": _serialize_user(admin) if admin else None,
        }

    auth_header = request.headers.get("Authorization", "")
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    payload = verify_session_token(token, settings)
    if not payload:
        raise HTTPException(status_code=401, detail="Session expired or unauthenticated.")

    user = db.get(PacerUser, int(payload.get("uid", 0))) if payload.get("uid") else db.scalar(select(PacerUser).where(PacerUser.username == payload.get("sub")))
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Account disabled or removed.")

    return {
        "authenticated": True,
        "auth_enabled": True,
        "username": user.username,
        "expires_at": payload.get("exp"),
        "user": _serialize_user(user),
    }


# ---------------- Admin Multi-User & Permissions CRUD ----------------
@users_router.get("")
def list_users(db: Session = Depends(get_db)) -> dict:
    users = db.scalars(select(PacerUser).order_by(PacerUser.id)).all()
    return {
        "users": [_serialize_user(u) for u in users],
        "all_permissions": ALL_PERMISSIONS,
        "role_presets": ROLE_DEFAULT_PERMISSIONS,
    }


@users_router.post("")
def create_user(req: UserCreateRequest, db: Session = Depends(get_db)) -> dict:
    uname = req.username.strip()
    if db.scalar(select(PacerUser).where(PacerUser.username == uname)):
        raise HTTPException(status_code=409, detail=f"Username '{uname}' already exists.")

    role = req.role if req.role in ROLE_DEFAULT_PERMISSIONS else "viewer"
    perms = list(ALL_PERMISSIONS) if role == "admin" else (req.permissions if req.permissions is not None else list(ROLE_DEFAULT_PERMISSIONS[role]))
    perms = [p for p in perms if p in ALL_PERMISSIONS]

    default_route = req.default_route.strip()
    if not default_route:
        if role == "tv_kiosk":
            first_board = req.allowed_tv_boards[0] if req.allowed_tv_boards else None
            default_route = f"/tv-studio?board={first_board}&kiosk=1" if first_board else "/tv-studio?kiosk=1"
        else:
            default_route = "/"

    user = PacerUser(
        username=uname,
        display_name=req.display_name.strip() or uname,
        password_hash=hash_password(req.password),
        role=role,
        is_active=req.is_active,
        permissions=perms,
        allowed_tv_boards=list(req.allowed_tv_boards or []),
        default_route=default_route,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _serialize_user(user)


@users_router.put("/{user_id}")
def update_user(user_id: int, req: UserUpdateRequest, db: Session = Depends(get_db)) -> dict:
    user = db.get(PacerUser, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found.")

    if req.display_name is not None:
        user.display_name = req.display_name.strip()
    if req.password and req.password.strip():
        if len(req.password.strip()) < 4:
            raise HTTPException(status_code=400, detail="Password must be at least 4 characters.")
        user.password_hash = hash_password(req.password.strip())
    if req.role is not None and req.role in ROLE_DEFAULT_PERMISSIONS:
        user.role = req.role
    if req.is_active is not None:
        user.is_active = req.is_active
    if req.permissions is not None:
        user.permissions = list(ALL_PERMISSIONS) if user.role == "admin" else [p for p in req.permissions if p in ALL_PERMISSIONS]
    if req.allowed_tv_boards is not None:
        user.allowed_tv_boards = list(req.allowed_tv_boards)
    if req.default_route is not None:
        user.default_route = req.default_route.strip() or ("/tv-studio?kiosk=1" if user.role == "tv_kiosk" else "/")

    db.commit()
    db.refresh(user)
    return _serialize_user(user)


@users_router.delete("/{user_id}")
def delete_user(user_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    user = db.get(PacerUser, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found.")
    caller_uid = getattr(request.state, "user_id", None)
    if caller_uid == user.id:
        raise HTTPException(status_code=400, detail="Cannot delete your own logged-in admin account.")
    if user.role == "admin":
        other_admins = db.scalars(select(PacerUser).where(PacerUser.role == "admin", PacerUser.id != user.id)).all()
        if not other_admins:
            raise HTTPException(status_code=400, detail="Cannot delete the last remaining admin account.")
    db.delete(user)
    db.commit()
    return {"deleted": user_id}
