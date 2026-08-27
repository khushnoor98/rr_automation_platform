"""M7: MLflow trace integration for LLM observability. No-ops outside a real Databricks deploy."""
from __future__ import annotations
import logging
import os

logger = logging.getLogger("rr_agent.observability")


def _mock_mode() -> bool:
    return os.getenv("DATABRICKS_MODEL") == "mock" or not os.getenv("DATABRICKS_HOST")


def enable_tracing() -> None:
    """Routes LangGraph/LangChain LLM call traces to the Databricks-hosted MLflow tracking server.

    Skipped in CI/local dev (no workspace to send traces to) — mirrors the same
    DATABRICKS_MODEL/DATABRICKS_HOST gate _make_llm() uses in graph.py.

    Best-effort only: tracing is observability, not the chat path — a missing dep or a
    network hiccup talking to the workspace must never stop the app from starting.
    """
    if _mock_mode() or os.getenv("DISABLE_TRACING"):
        return
    try:
        import mlflow  # lazy: only needed once we're actually pointed at a workspace

        mlflow.set_tracking_uri("databricks")
        mlflow.set_experiment(os.getenv("MLFLOW_EXPERIMENT_NAME", "/Shared/rr-agent-traces"))
        mlflow.langchain.autolog()
    except Exception:
        logger.exception("MLflow tracing setup failed — continuing without tracing")
