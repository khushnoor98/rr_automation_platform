"""M4: Unity Catalog grounding — table search + RR dedup via the Databricks SQL Statements REST API.

Reuses the same env vars and REST pattern as server/db/client.ts's query(), just from Python.
"""
from __future__ import annotations
import os
import re

import httpx

from databricks_auth import get_auth_header

HOST = os.getenv("DATABRICKS_HOST", "").replace("https://", "").replace("http://", "")
WAREHOUSE_ID = (os.getenv("DATABRICKS_SQL_PATH", "").rstrip("/").split("/") or [""])[-1]
SCHEMA = os.getenv("DATABRICKS_SCHEMA", "rr_portal")

STOPWORDS = {"into", "with", "from", "this", "that", "data", "team", "into", "will", "have"}

_MOCK_TABLES = [
    {"table_schema": "retail", "table_name": "upi_transactions"},
    {"table_schema": "retail", "table_name": "merchant_category_codes"},
]
_MOCK_DUPLICATES: list[dict] = []


def _mock_mode() -> bool:
    # Can't check OAuth M2M availability without a network call, so this stays a synchronous
    # env-presence check — true if neither credential path (service-principal or PAT) exists.
    has_oauth = bool(os.getenv("DATABRICKS_CLIENT_ID")) and bool(os.getenv("DATABRICKS_CLIENT_SECRET"))
    has_credential = has_oauth or bool(os.getenv("DATABRICKS_TOKEN"))
    return os.getenv("DATABRICKS_MODEL") == "mock" or not HOST or not has_credential


def _keywords(brief: str, limit: int = 4) -> list[str]:
    words = {w.lower() for w in re.findall(r"[a-zA-Z]{4,}", brief)} - STOPWORDS
    return list(words)[:limit]


async def _run_statement(statement: str, parameters: list[dict]) -> list[dict]:
    headers = {**(await get_auth_header()), "Content-Type": "application/json"}
    async with httpx.AsyncClient(timeout=15) as client:
        res = await client.post(
            f"https://{HOST}/api/2.0/sql/statements",
            headers=headers,
            json={
                "warehouse_id": WAREHOUSE_ID,
                "statement": statement,
                "parameters": parameters,
                "schema": SCHEMA,
                "wait_timeout": "10s",
                "on_wait_timeout": "CONTINUE",
            },
        )
        res.raise_for_status()
        data = res.json()
    if data["status"]["state"] == "FAILED":
        raise RuntimeError(data["status"].get("error", {}).get("message", "SQL execution failed"))
    cols = [c["name"] for c in data.get("manifest", {}).get("schema", {}).get("columns", [])]
    rows = data.get("result", {}).get("data_array") or []
    return [dict(zip(cols, row)) for row in rows]


async def _search_tables(keywords: list[str]) -> list[dict]:
    conditions, parameters = [], []
    for i, kw in enumerate(keywords):
        name = f"p{i}"
        conditions.append(f"table_name ILIKE :{name}")
        parameters.append({"name": name, "value": f"%{kw}%", "type": "STRING"})
    statement = f"SELECT table_schema, table_name FROM information_schema.tables WHERE {' OR '.join(conditions)} LIMIT 5"
    return await _run_statement(statement, parameters)


async def _search_duplicates(keywords: list[str]) -> list[dict]:
    conditions, parameters = [], []
    for i, kw in enumerate(keywords):
        name = f"p{i}"
        conditions.append(f"lower(title) LIKE :{name}")
        parameters.append({"name": name, "value": f"%{kw}%", "type": "STRING"})
    statement = f"SELECT id, title FROM rrs WHERE {' OR '.join(conditions)} LIMIT 5"
    return await _run_statement(statement, parameters)


async def ground_context(brief: str) -> tuple[list[dict], list[dict]]:
    """Returns (context_docs, duplicate_rrs) — grounds the draft in real UC tables, flags likely duplicate RRs."""
    keywords = _keywords(brief)
    if _mock_mode() or not keywords:
        return _MOCK_TABLES, _MOCK_DUPLICATES
    try:
        return await _search_tables(keywords), await _search_duplicates(keywords)
    except Exception:
        # ponytail: grounding is best-effort — a flaky warehouse shouldn't block drafting
        return [], []
