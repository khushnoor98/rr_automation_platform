from __future__ import annotations
import asyncio
import json
import logging
import os
import sys
import time
import uuid
from collections import defaultdict
from contextlib import asynccontextmanager
from datetime import datetime, timezone

import jwt
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import Command
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from graph import SECTIONS, build_graph, chat_turn, summarize_turn, validate_turn
from observability import enable_tracing
from models import (
    ApprovalsRoutedEvent,
    ApprovalStageStatus,
    CardDraftEvent,
    CardUpdatedEvent,
    Checkpoint,
    CheckpointCreatedEvent,
    ContextUsage,
    ContextUsageEvent,
    DoneEvent,
    DraftCard,
    InterruptEvent,
    MessageDeltaEvent,
    StateCompactedEvent,
)

load_dotenv()
enable_tracing()

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
audit_log = logging.getLogger("rr_agent.audit")

# RS256 (asymmetric) is preferred once the keypair is provisioned; HS256 remains supported
# so tokens issued before the JWT_PUBLIC_KEY/JWT_PRIVATE_KEY rollout keep working.
JWT_SECRET = os.getenv("JWT_SECRET", "")
JWT_PUBLIC_KEY = os.getenv("JWT_PUBLIC_KEY", "")
if not JWT_SECRET and not JWT_PUBLIC_KEY:
    raise RuntimeError("Set JWT_SECRET (HS256) or JWT_PUBLIC_KEY (RS256) to verify tokens")
_VERIFY_KEY = JWT_PUBLIC_KEY or JWT_SECRET
_VERIFY_ALGORITHMS = ["RS256"] if JWT_PUBLIC_KEY else ["HS256"]

ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",")

RR_SECTIONS = SECTIONS  # backward-compat alias for tests

# ponytail: in-memory, per-process — resets on restart and won't work across multiple
# instances. Move to Redis (or similar) if the app ever runs with >1 replica.
RATE_LIMIT_WINDOW_S = 60
RATE_LIMIT_MAX = 120  # generous cap for one interactive user (includes 2s checkpoint polling)
_rate_buckets: dict[str, list[float]] = defaultdict(list)

# ── App lifecycle ─────────────────────────────────────────────────────────────

_graph = None


@asynccontextmanager
async def lifespan(_: FastAPI):
    global _graph
    db_url = os.getenv("DATABASE_URL", "")
    if "postgres" in db_url:
        # M2: persistent checkpointer backed by Databricks Lakebase
        from psycopg.rows import dict_row
        from psycopg_pool import AsyncConnectionPool
        from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
        # Matches AsyncPostgresSaver's own documented connection requirements (see its
        # from_conn_string classmethod): autocommit=True — setup()'s migrations include
        # `CREATE INDEX CONCURRENTLY`, which Postgres refuses inside a transaction block, and
        # every pooled connection defaults to one otherwise; row_factory=dict_row — the saver's
        # queries read columns by name; prepare_threshold=0 — server-side prepared statements
        # don't play well with a connection pool cycling through many short-lived borrows.
        pool = AsyncConnectionPool(
            conninfo=db_url, max_size=10, open=False,
            kwargs={"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row},
        )
        await pool.open()
        cp = AsyncPostgresSaver(pool)
        await cp.setup()  # idempotent: creates tables if absent
        _graph = build_graph(cp)
        yield
        await pool.close()
    else:
        # Module-level MemorySaver already in place; nothing to do
        yield


app = FastAPI(title="RR Agent", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ponytail: module-level fallback so tests (which skip lifespan) get a working graph immediately
_graph = build_graph(MemorySaver())

# Frontend checkpoint rail (graph state lives in checkpointer; this tracks UI checkpoints)
_threads: dict[str, dict] = {}


# ── Auth ──────────────────────────────────────────────────────────────────────

def _check_rate_limit(user_id: str) -> None:
    now = time.monotonic()
    bucket = _rate_buckets[user_id]
    cutoff = now - RATE_LIMIT_WINDOW_S
    while bucket and bucket[0] < cutoff:
        bucket.pop(0)
    if len(bucket) >= RATE_LIMIT_MAX:
        raise HTTPException(status_code=429, detail="Rate limit exceeded — try again shortly")
    bucket.append(now)


def verify_token(x_rr_token: str | None = Header(default=None)) -> dict:
    if not x_rr_token:
        raise HTTPException(status_code=401, detail="Missing X-RR-Token header")
    try:
        payload = jwt.decode(x_rr_token, _VERIFY_KEY, algorithms=_VERIFY_ALGORITHMS)
    except jwt.InvalidTokenError as e:
        raise HTTPException(status_code=401, detail=f"Invalid token: {e}")
    _check_rate_limit(payload.get("userId", "unknown"))
    return payload


def _check_thread_access(thread_id: str, user: dict) -> None:
    """First caller to touch a thread owns it; anyone else is denied. Also the audit-log entry point."""
    store = _threads.setdefault(thread_id, {"checkpoints": []})
    user_id = user.get("userId", "unknown")
    owner = store.get("owner")
    if owner is None:
        store["owner"] = user_id
    elif owner != user_id:
        audit_log.warning("thread access denied user=%s thread=%s owner=%s", user_id, thread_id, owner)
        raise HTTPException(status_code=403, detail="Not authorized for this thread")


# ── Helpers ───────────────────────────────────────────────────────────────────

def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _make_checkpoint(label: str, kind: str, parent_id: str | None = None) -> Checkpoint:
    return Checkpoint(**{
        "id": str(uuid.uuid4()),
        "parentId": parent_id,
        "label": label,
        "detail": label,
        "kind": kind,
        "createdAt": _now(),
        "compacted": False,
    })


def _sse(event: BaseModel) -> dict:
    return {"data": event.model_dump_json(by_alias=True)}


def _estimate_usage(vals: dict) -> ContextUsage:
    token_usage = vals.get("token_usage") or {}
    if token_usage.get("total"):
        live = token_usage["total"]
    else:
        chars = sum(len(getattr(m, "content", "") or "") for m in vals.get("messages", []))
        live = max(chars // 4, 500)
    window = 128_000
    # ponytail: rough per-compaction fold size, good enough to move the meter
    compacted_tokens = vals.get("compact_count", 0) * 600
    return ContextUsage(**{
        "liveTokens": live,
        "windowTokens": window,
        "activePct": round(min(live / window * 100, 95.0), 1),
        "compactedPct": round(min(compacted_tokens / window * 100, 50.0), 1),
        "autoCompact": vals.get("auto_compact", True),
    })


def _compaction_event(thread_id: str, vals: dict) -> StateCompactedEvent | None:
    """Diffs compact_count against the last-seen value for this thread and marks folded checkpoints."""
    store = _threads.setdefault(thread_id, {"checkpoints": []})
    count = vals.get("compact_count", 0)
    if count <= store.get("compact_count", 0):
        return None
    store["compact_count"] = count
    folded = store["checkpoints"][:-1]  # everything but the current/latest checkpoint
    removed_ids = [c.id for c in folded if not c.compacted]
    for c in folded:
        c.compacted = True
    if not removed_ids:
        return None
    return StateCompactedEvent(type="state.compacted", removed_checkpoint_ids=removed_ids, summary_id=str(uuid.uuid4()))


def _approvals_event(vals: dict) -> ApprovalsRoutedEvent | None:
    stages = vals.get("approval_stages")
    if not stages:
        return None
    return ApprovalsRoutedEvent(type="approvals.routed", stages=[ApprovalStageStatus(**s) for s in stages])


def _pending_section(snapshot) -> str | None:
    try:
        return snapshot.tasks[0].interrupts[0].value.get("section")
    except (IndexError, AttributeError, TypeError):
        accepted = snapshot.values.get("accepted") or []
        return next((s for s in SECTIONS if s not in accepted), None)


# ── Stream generators ─────────────────────────────────────────────────────────

async def stream_events(thread_id: str, brief: str, repo_ref: str = "", auto_compact: bool = True):
    store = _threads.setdefault(thread_id, {"checkpoints": []})
    config = {"configurable": {"thread_id": thread_id}}

    yield _sse(MessageDeltaEvent(type="message.delta", text="Analyzing your brief…"))
    await asyncio.sleep(0.05)

    await _graph.ainvoke(
        {
            "brief": brief, "repo_ref": repo_ref, "cards": [], "accepted": [], "messages": [],
            "auto_compact": auto_compact,
        },
        config,
    )

    snapshot = await _graph.aget_state(config)
    vals = snapshot.values

    intro = next(
        (getattr(m, "content", "") for m in reversed(vals.get("messages", []))
         if getattr(m, "type", "") == "ai" and not getattr(m, "content", "").startswith("{")),
        None,
    )
    if intro:
        yield _sse(MessageDeltaEvent(type="message.delta", text=intro))
        await asyncio.sleep(0.05)

    for card_dict in vals.get("cards", []):
        yield _sse(CardDraftEvent(type="card.draft", card=DraftCard(**card_dict)))
        await asyncio.sleep(0.1)

    cp = _make_checkpoint("Initial draft", "agent")
    store["checkpoints"].append(cp)
    yield _sse(CheckpointCreatedEvent(type="checkpoint.created", checkpoint=cp))
    yield _sse(ContextUsageEvent(type="context.usage", usage=_estimate_usage(vals)))

    if snapshot.next:
        yield _sse(InterruptEvent(type="interrupt", reason="await_review", section=_pending_section(snapshot)))
    else:
        approvals = _approvals_event(vals)
        if approvals:
            yield _sse(approvals)
            await asyncio.sleep(0.05)
        yield _sse(DoneEvent(type="done"))


async def resume_events(thread_id: str, section: str, action: str, fields: list | None, auto_compact: bool = True, text: str | None = None):
    store = _threads.setdefault(thread_id, {"checkpoints": []})
    config = {"configurable": {"thread_id": thread_id}}

    await _graph.aupdate_state(config, {"auto_compact": auto_compact})
    await _graph.ainvoke(Command(resume={"action": action, "fields": fields, "text": text}), config)

    snapshot = await _graph.aget_state(config)
    vals = snapshot.values

    if action == "message":
        # NLP follow-up: surface the agent's reply before the revised card
        reply = next(
            (getattr(m, "content", "") for m in reversed(vals.get("messages", []))
             if getattr(m, "type", "") == "ai"),
            None,
        )
        if reply:
            yield _sse(MessageDeltaEvent(type="message.delta", text=reply))
            await asyncio.sleep(0.05)

    decided = next((c for c in vals.get("cards", []) if c["section"] == section), None)
    if decided:
        yield _sse(CardUpdatedEvent(type="card.updated", section=section, card=DraftCard(**decided)))
        await asyncio.sleep(0.1)

    compaction = _compaction_event(thread_id, vals)
    if compaction:
        yield _sse(compaction)
        await asyncio.sleep(0.05)

    prev_id = store["checkpoints"][-1].id if store["checkpoints"] else None
    verb = {"accept": "accepted", "message": "revised via chat"}.get(action, "edited")
    label = f"{section.replace('_', ' ').title()} {verb}"
    cp = _make_checkpoint(label, "accept" if action == "accept" else "edit", parent_id=prev_id)
    store["checkpoints"].append(cp)
    yield _sse(CheckpointCreatedEvent(type="checkpoint.created", checkpoint=cp))
    yield _sse(ContextUsageEvent(type="context.usage", usage=_estimate_usage(vals)))

    if snapshot.next:
        yield _sse(InterruptEvent(type="interrupt", reason="await_review", section=_pending_section(snapshot)))
    else:
        approvals = _approvals_event(vals)
        if approvals:
            yield _sse(approvals)
            await asyncio.sleep(0.05)
        yield _sse(DoneEvent(type="done"))


# ── Request bodies ────────────────────────────────────────────────────────────

class StreamBody(BaseModel):
    thread_id: str
    brief: str
    repo_ref: str = ""
    auto_compact: bool = True


class ResumeBody(BaseModel):
    thread_id: str
    section: str
    action: str
    fields: list[dict] | None = None
    text: str | None = None  # free-text instruction for action == "message"
    auto_compact: bool = True


class RestoreBody(BaseModel):
    thread_id: str
    checkpoint_id: str


class ChatBody(BaseModel):
    thread_id: str
    messages: list[dict]  # [{role: "user"|"assistant", text: str}]
    form_state: dict = {}
    page: str = "rr-form"


class ValidateBody(BaseModel):
    thread_id: str
    reviewer_role: str = "rr-team"
    form_state: dict = {}
    message: str = "validate all"


class SummarizeBody(BaseModel):
    rr_content: dict


class SummarizeResponse(BaseModel):
    summary_text: str


# ── Endpoints ─────────────────────────────────────────────────────────────────

@app.post("/agents/stream")
async def agent_stream(body: StreamBody, user: dict = Depends(verify_token)):
    _check_thread_access(body.thread_id, user)
    audit_log.info("stream user=%s thread=%s", user.get("userId"), body.thread_id)
    return EventSourceResponse(stream_events(body.thread_id, body.brief, body.repo_ref, body.auto_compact))


@app.post("/agents/resume")
async def agent_resume(body: ResumeBody, user: dict = Depends(verify_token)):
    _check_thread_access(body.thread_id, user)
    audit_log.info("resume user=%s thread=%s section=%s action=%s", user.get("userId"), body.thread_id, body.section, body.action)
    return EventSourceResponse(
        resume_events(body.thread_id, body.section, body.action, body.fields, body.auto_compact, body.text)
    )


@app.post("/agents/chat")
async def agent_chat(body: ChatBody, user: dict = Depends(verify_token)):
    _check_thread_access(body.thread_id, user)
    audit_log.info("chat user=%s thread=%s turns=%d", user.get("userId"), body.thread_id, len(body.messages))
    return await chat_turn(body.messages, body.form_state, body.page)


@app.post("/agents/validate")
async def agent_validate(body: ValidateBody, user: dict = Depends(verify_token)):
    _check_thread_access(body.thread_id, user)
    audit_log.info("validate user=%s thread=%s role=%s", user.get("userId"), body.thread_id, body.reviewer_role)
    return await validate_turn(body.reviewer_role, body.form_state, body.message)


@app.post("/agents/summarize", response_model=SummarizeResponse)
async def agent_summarize(body: SummarizeBody, user: dict = Depends(verify_token)):
    # Not thread-gated — a summary isn't part of the drafting/review thread, it's a one-shot
    # call the Node backend makes on an RR the caller can already modify (checked there).
    audit_log.info("summarize user=%s", user.get("userId"))
    summary_text = await summarize_turn(body.rr_content)
    return SummarizeResponse(summary_text=summary_text)


@app.get("/agents/checkpoints/{thread_id}")
def get_checkpoints(thread_id: str, user: dict = Depends(verify_token)):
    _check_thread_access(thread_id, user)
    cps = _threads.get(thread_id, {}).get("checkpoints", [])
    return [json.loads(cp.model_dump_json(by_alias=True)) for cp in reversed(cps)]


@app.post("/agents/restore")
async def agent_restore(body: RestoreBody, user: dict = Depends(verify_token)):
    _check_thread_access(body.thread_id, user)
    audit_log.info("restore user=%s thread=%s checkpoint=%s", user.get("userId"), body.thread_id, body.checkpoint_id)

    async def gen():
        # M2: real time-travel — read graph state at the specific checkpoint
        config = {
            "configurable": {
                "thread_id": body.thread_id,
                "checkpoint_id": body.checkpoint_id,
            }
        }
        try:
            snapshot = await _graph.aget_state(config)
            cards = snapshot.values.get("cards", [])
            accepted = snapshot.values.get("accepted") or []
        except Exception:
            cards, accepted = [], []

        for card_dict in cards:
            yield _sse(CardDraftEvent(type="card.draft", card=DraftCard(**card_dict)))
            await asyncio.sleep(0.1)

        store = _threads.get(body.thread_id, {})
        cps = store.get("checkpoints", [])
        # Find the matching UI checkpoint; fall back to latest
        match = next((c for c in cps if c.id == body.checkpoint_id), cps[-1] if cps else None)
        if match:
            yield _sse(CheckpointCreatedEvent(type="checkpoint.created", checkpoint=match))

        pending = next((s for s in SECTIONS if s not in accepted), None)
        if pending:
            yield _sse(InterruptEvent(type="interrupt", reason="await_review", section=pending))

    return EventSourceResponse(gen())


if __name__ == "__main__":
    # `python app.py` for local dev (not `uvicorn app:app`). Windows-only: uvicorn's own
    # loop factory hardcodes ProactorEventLoop on win32 (see uvicorn/loops/asyncio.py) —
    # it does NOT consult asyncio.get_event_loop_policy(), so setting the ambient policy
    # (the usual fix for this class of problem) has no effect on uvicorn specifically.
    # psycopg's async pool (AsyncPostgresSaver, when DATABASE_URL is set) can't run under
    # Proactor, so pass uvicorn's own `loop=` override instead — its supported mechanism
    # for exactly this. No-op on Linux (Databricks Apps' actual deploy target via app.yaml's
    # `uvicorn app:app`, which never hits this at all).
    import uvicorn
    loop = asyncio.SelectorEventLoop if sys.platform == "win32" else "auto"
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("AGENT_PORT", "8000")), loop=loop)
