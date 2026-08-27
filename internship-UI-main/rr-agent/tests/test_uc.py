"""M4 tests: Unity Catalog grounding — mock fallback, keyword extraction, injection-safe params."""
from __future__ import annotations
import os

os.environ.setdefault("JWT_SECRET", "test-secret")
os.environ.setdefault("DATABRICKS_MODEL", "mock")

import pytest

import uc


def test_mock_mode_returns_canned_context_docs():
    # No DATABRICKS_HOST/TOKEN in the test env -> _mock_mode() is True
    assert uc._mock_mode()


@pytest.mark.asyncio
async def test_ground_context_mock_fallback():
    context_docs, duplicate_rrs = await uc.ground_context("UPI enrichment for retail fraud scoring")
    assert context_docs == uc._MOCK_TABLES
    assert duplicate_rrs == uc._MOCK_DUPLICATES


def test_keywords_extraction_filters_stopwords_and_short_words():
    keywords = uc._keywords("ingest UPI txn data into the retail team with fraud scoring")
    assert "with" not in keywords
    assert "into" not in keywords
    assert "data" not in keywords
    assert all(len(k) >= 4 for k in keywords)


@pytest.mark.asyncio
async def test_search_tables_never_interpolates_raw_keyword_into_sql(monkeypatch):
    """A brief containing SQL syntax must never reach the statement text itself, only the parameters list."""
    captured = {}

    async def fake_run_statement(statement, parameters):
        captured["statement"] = statement
        captured["parameters"] = parameters
        return []

    monkeypatch.setattr(uc, "_run_statement", fake_run_statement)
    malicious_keyword = "x'; drop table rrs; --"
    await uc._search_tables([malicious_keyword])

    assert malicious_keyword not in captured["statement"]
    assert captured["statement"].count(":p") == 1
    assert captured["parameters"][0]["value"] == f"%{malicious_keyword}%"
