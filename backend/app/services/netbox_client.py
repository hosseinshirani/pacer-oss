import logging
import time
from typing import Any
from urllib.parse import urlsplit, urlunsplit

import httpx

from app.config import Settings

logger = logging.getLogger(__name__)


class NetBoxClientError(Exception):
    """Raised when NetBox cannot be reached or returns an error response."""


class NetBoxClient:
    """Async read-only REST API client for NetBox v4.7.5."""

    def __init__(self, settings: Settings) -> None:
        self.base_url = settings.netbox_base_url
        self.auth_header = settings.resolved_netbox_auth_header
        self.verify_ssl = settings.netbox_verify_ssl
        self.timeout = settings.netbox_timeout_seconds
        self.page_size = settings.netbox_page_size

    def _headers(self) -> dict[str, str]:
        headers = {
            "Accept": "application/json",
            "User-Agent": "Pacer-Network-Intelligence/1.0",
        }
        if self.auth_header:
            headers["Authorization"] = self.auth_header
        return headers

    def _normalize_next_url(self, next_url: str) -> str:
        """
        NetBox behind a reverse proxy may emit http:// in `next` pagination links.
        Preserve path and query while forcing the configured base_url scheme & host.
        """
        if next_url.startswith("/"):
            return f"{self.base_url}{next_url}"
        base_parts = urlsplit(self.base_url)
        next_parts = urlsplit(next_url)
        return urlunsplit(
            (base_parts.scheme, base_parts.netloc, next_parts.path, next_parts.query, "")
        )

    def _check_configured(self) -> None:
        if not self.base_url:
            raise NetBoxClientError("NETBOX_URL is not configured in environment.")
        if not self.auth_header:
            raise NetBoxClientError("NETBOX_API_TOKEN is not configured in environment.")

    async def test_connection(self) -> dict[str, Any]:
        self._check_configured()
        url = f"{self.base_url}/api/status/"
        start = time.perf_counter()
        try:
            async with httpx.AsyncClient(
                verify=self.verify_ssl,
                timeout=self.timeout,
                follow_redirects=True,
            ) as client:
                resp = await client.get(url, headers=self._headers())
            latency_ms = int((time.perf_counter() - start) * 1000)
            if resp.status_code == 401:
                raise NetBoxClientError("Authentication failed (HTTP 401). Check NETBOX_API_TOKEN and NETBOX_AUTH_SCHEME.")
            if resp.status_code == 403:
                raise NetBoxClientError("Access forbidden (HTTP 403). Ensure the NetBox token has read permissions.")
            resp.raise_for_status()
            data = resp.json()
            return {
                "reachable": True,
                "netbox_url": self.base_url,
                "netbox_version": data.get("netbox-version"),
                "python_version": data.get("python-version"),
                "latency_ms": latency_ms,
                "error": None,
            }
        except NetBoxClientError:
            raise
        except httpx.HTTPError as exc:
            raise NetBoxClientError(f"Unable to reach NetBox at {self.base_url}: {exc}") from exc

    async def fetch_all(self, endpoint: str) -> list[dict[str, Any]]:
        """
        Fetch all paginated items from a NetBox REST API list endpoint (read-only GET).
        Example endpoint: '/api/dcim/devices/'
        """
        self._check_configured()
        url: str | None = f"{self.base_url}{endpoint}?limit={self.page_size}&offset=0"
        results: list[dict[str, Any]] = []
        pages = 0

        try:
            async with httpx.AsyncClient(
                verify=self.verify_ssl,
                timeout=self.timeout,
                follow_redirects=True,
            ) as client:
                while url:
                    resp = await client.get(url, headers=self._headers())
                    if resp.status_code in (401, 403):
                        raise NetBoxClientError(
                            f"NetBox authorization error ({resp.status_code}) on {endpoint}."
                        )
                    resp.raise_for_status()
                    payload = resp.json()
                    batch = payload.get("results", [])
                    results.extend(batch)
                    pages += 1
                    raw_next = payload.get("next")
                    url = self._normalize_next_url(raw_next) if raw_next else None
                    if pages > 1000:
                        logger.warning("Pagination safety limit hit for %s", endpoint)
                        break
        except NetBoxClientError:
            raise
        except httpx.HTTPError as exc:
            raise NetBoxClientError(f"NetBox request failed on {endpoint}: {exc}") from exc

        logger.info("Fetched %d records from %s (%d pages)", len(results), endpoint, pages)
        return results
