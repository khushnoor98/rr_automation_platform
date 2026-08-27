"""M7 tests: MLflow tracing gate — must no-op (and not require mlflow installed) outside a real deploy."""
from __future__ import annotations
import os

os.environ.setdefault("JWT_SECRET", "test-secret")
os.environ.setdefault("DATABRICKS_MODEL", "mock")

import observability


def test_mock_mode_skips_tracing_without_importing_mlflow():
    # mlflow isn't installed in this test environment at all — if enable_tracing() tried to
    # import it outside the gate, this would raise ModuleNotFoundError instead of returning.
    assert observability._mock_mode()
    observability.enable_tracing()  # must return cleanly, no import attempted


def test_real_mode_gate_flips_off_with_databricks_host(monkeypatch):
    monkeypatch.setenv("DATABRICKS_HOST", "example.databricks.com")
    monkeypatch.delenv("DATABRICKS_MODEL", raising=False)
    assert not observability._mock_mode()
