"""M4: Unity Catalog grounding — related-table search via the Databricks SQL Statements REST
API, RR dedup via a direct Lakebase query.

Table search reuses the same env vars and REST pattern as server/db/client.ts's query(), just
from Python. RR dedup used to go through that same REST path against
workspace.rr_portal.rrs — a copy of the SQL-Warehouse-backed schema that predates the move to
Lakebase and that nothing writes to anymore, so every duplicate-RR check was silently running
against frozen, pre-migration data. It now queries rr_portal.rrs directly on the same Lakebase
instance server/db/request-context.ts's pool uses (DATABASE_URL — see .env.example), which is
the only place RR rows are actually written today.
"""
from __future__ import annotations
import os
import re

import httpx
import psycopg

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


def _lakebase_available() -> bool:
    return "postgres" in os.getenv("DATABASE_URL", "")


async def _search_duplicates(keywords: list[str]) -> list[dict]:
    """Live RR dedup check — queries Lakebase directly, not the SQL Warehouse (see module
    docstring for why: the warehouse-backed copy is stale)."""
    conditions, params = [], []
    for kw in keywords:
        conditions.append("lower(title) LIKE %s")
        params.append(f"%{kw}%")
    statement = f"SELECT id, title FROM rr_portal.rrs WHERE {' OR '.join(conditions)} LIMIT 5"
    async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as conn:
        async with conn.cursor() as cur:
            await cur.execute(statement, params)
            rows = await cur.fetchall()
            cols = [d.name for d in cur.description]
    return [dict(zip(cols, row)) for row in rows]


async def ground_context(brief: str) -> tuple[list[dict], list[dict]]:
    """Returns (context_docs, duplicate_rrs) — grounds the draft in real UC tables, flags likely duplicate RRs."""
    keywords = _keywords(brief)
    if not keywords:
        return _MOCK_TABLES, _MOCK_DUPLICATES

    context_docs = _MOCK_TABLES
    if not _mock_mode():
        try:
            context_docs = await _search_tables(keywords)
        except Exception:
            # ponytail: grounding is best-effort — a flaky warehouse shouldn't block drafting
            context_docs = []

    duplicate_rrs = _MOCK_DUPLICATES
    if _lakebase_available():
        try:
            duplicate_rrs = await _search_duplicates(keywords)
        except Exception:
            # ponytail: same best-effort reasoning — a flaky Lakebase connection shouldn't block drafting
            duplicate_rrs = []

    return context_docs, duplicate_rrs
