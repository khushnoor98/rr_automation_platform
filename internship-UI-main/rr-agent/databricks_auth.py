"""Mints Databricks OAuth M2M (client-credentials) tokens for this app's own service principal —
Python counterpart to server/lib/databricksAuth.ts's getAppServiceToken(), same idea and same
fallback precedence, used by uc.py's Unity Catalog SQL calls.

Databricks Apps auto-injects DATABRICKS_CLIENT_ID/DATABRICKS_CLIENT_SECRET/DATABRICKS_HOST for
this app's own service principal — nothing to provision beyond the app already existing. When
running outside a Databricks App (local dev), these aren't present, so callers fall back to the
DATABRICKS_TOKEN PAT already configured for local dev instead.
"""
from __future__ import annotations
import os
import time

import httpx

_cached: dict | None = None  # {"token": str, "expires_at": float (time.monotonic() clock)}


def _base_url(host: str) -> str:
    return host if host.startswith("http") else f"https://{host}"


async def get_service_token() -> str | None:
    """OAuth M2M access token for this app's own service principal, or None if client-credentials
    aren't available (local dev) — callers should fall back to DATABRICKS_TOKEN in that case."""
    host = os.getenv("DATABRICKS_HOST", "")
    client_id = os.getenv("DATABRICKS_CLIENT_ID", "")
    client_secret = os.getenv("DATABRICKS_CLIENT_SECRET", "")
    if not host or not client_id or not client_secret:
        return None

    global _cached
    if _cached and _cached["expires_at"] > time.monotonic() + 30:
        return _cached["token"]

    async with httpx.AsyncClient(timeout=10) as client:
        res = await client.post(
            f"{_base_url(host)}/oidc/v1/token",
            auth=(client_id, client_secret),
            data={"grant_type": "client_credentials", "scope": "all-apis"},
        )
        res.raise_for_status()
        data = res.json()

    _cached = {"token": data["access_token"], "expires_at": time.monotonic() + data["expires_in"]}
    return _cached["token"]


async def get_auth_header() -> dict[str, str]:
    """Bearer header using OAuth M2M when available, else the static DATABRICKS_TOKEN PAT
    (local dev fallback) — same precedence databricksAuth.ts uses on the Node side."""
    token = await get_service_token() or os.getenv("DATABRICKS_TOKEN", "")
    return {"Authorization": f"Bearer {token}"} if token else {}
