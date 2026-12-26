from functools import lru_cache
import hashlib
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "postgresql+psycopg://pacer:pacer@db:5432/pacer"
    netbox_url: str = ""
    netbox_api_token: str = ""
    netbox_write_token: str = ""
    netbox_auth_scheme: str = "auto"  # auto | Token | Bearer
    netbox_verify_ssl: bool = True
    netbox_timeout_seconds: float = 30.0
    netbox_page_size: int = 250

    # Authentication & QR public URL
    pacer_auth_enabled: bool = True
    pacer_auth_username: str = "admin"
    pacer_auth_password: str = "change_me_admin_password"
    pacer_auth_secret: str = ""
    pacer_session_ttl_hours: int = 168  # 7 days
    pacer_public_url: str = "http://localhost:8088"
    org_name: str = "Pacer NOC"

    # Optional default SSH credentials for remote Switch/Router Ping & Traceroute (Phase 6)
    network_ssh_username: str = ""
    network_ssh_password: str = ""
    network_ssh_enable_password: str = ""
    network_ssh_port: int = 22
    network_ssh_timeout: int = 15

    # Zabbix JSON-RPC Live Monitoring Integration
    zabbix_url: str = ""
    zabbix_api_token: str = ""
    zabbix_verify_ssl: bool = False
    zabbix_timeout_seconds: float = 15.0

    cors_origins: str = "http://localhost:8088,http://localhost:5173"
    switch_role_keywords: str = "switch,core,distribution,aggregation,access,tor,router,firewall"
    core_role_keywords: str = "core,backbone,border,core-switch,core-router"
    log_level: str = "INFO"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def switch_keywords(self) -> list[str]:
        return [k.strip().lower() for k in self.switch_role_keywords.split(",") if k.strip()]

    @property
    def core_keywords(self) -> list[str]:
        return [k.strip().lower() for k in self.core_role_keywords.split(",") if k.strip()]

    @property
    def netbox_base_url(self) -> str:
        return self.netbox_url.rstrip("/")

    @property
    def public_base_url(self) -> str:
        return (self.pacer_public_url or "http://localhost:8088").rstrip("/")

    @property
    def signing_secret(self) -> str:
        if self.pacer_auth_secret.strip():
            return self.pacer_auth_secret.strip()
        seed = f"pacer::{self.pacer_auth_username}::{self.pacer_auth_password}::{self.database_url}"
        return hashlib.sha256(seed.encode("utf-8")).hexdigest()

    def build_netbox_auth_header(self, override_token: str | None = None) -> str:
        token = (override_token or self.netbox_write_token or self.netbox_api_token).strip()
        if not token:
            return ""
        scheme = self.netbox_auth_scheme.strip()
        if scheme.lower() == "auto":
            return f"Bearer {token}" if token.startswith("nbt_") else f"Token {token}"
        return f"{scheme} {token}"

    @property
    def resolved_netbox_auth_header(self) -> str:
        token = self.netbox_api_token.strip()
        if not token:
            return ""
        scheme = self.netbox_auth_scheme.strip()
        if scheme.lower() == "auto":
            return f"Bearer {token}" if token.startswith("nbt_") else f"Token {token}"
        return f"{scheme} {token}"


@lru_cache
def get_settings() -> Settings:
    return Settings()
