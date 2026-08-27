"""M1 contract tests: validate graph-backed SSE events against Pydantic models."""
from __future__ import annotations
import json
import os
import re

# Set before any app/graph imports so _make_llm() picks up the mock
os.environ.setdefault("JWT_SECRET", "test-secret")
os.environ.setdefault("ALLOWED_ORIGINS", "http://localhost:5173")
os.environ.setdefault("DATABRICKS_MODEL", "mock")  # avoids real Databricks calls

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from httpx import ASGITransport, AsyncClient

from app import RR_SECTIONS, app, resume_events, stream_events  # noqa: E402
from models import (  # noqa: E402
    AgentEvent,
    ApprovalsRoutedEvent,
    CardDraftEvent,
    CardUpdatedEvent,
    CheckpointCreatedEvent,
    ContextUsageEvent,
    DoneEvent,
    ErrorEvent,
    InterruptEvent,
    MessageDeltaEvent,
    StateCompactedEvent,
)

SECRET = "test-secret"
ALL_EVENT_TYPES = [
    MessageDeltaEvent, CardDraftEvent, CardUpdatedEvent,
    CheckpointCreatedEvent, ContextUsageEvent, StateCompactedEvent,
    ApprovalsRoutedEvent, InterruptEvent, ErrorEvent, DoneEvent,
]


def make_token(user_id: str = "test") -> str:
    return jwt.encode({"userId": user_id, "role": "developer"}, SECRET, algorithm="HS256")


def parse_sse_frames(text: str) -> list[dict]:
    events = []
    for frame in re.split(r"\r?\n\r?\n", text):
        line = next((ln for ln in re.split(r"\r?\n", frame) if ln.startswith("data:")), None)
        if line:
            try:
                events.append(json.loads(line[5:].strip()))
            except json.JSONDecodeError:
                pass
    return events


# 1. Schema completeness — every event class has a `type` field
def test_all_event_types_have_type_field():
    for cls in ALL_EVENT_TYPES:
        assert "type" in cls.model_fields, f"{cls.__name__} missing 'type' field"


# 2. Stream 200 with valid JWT
@pytest.mark.asyncio
async def test_stream_200_valid_jwt():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.post(
            "/agents/stream",
            json={"thread_id": "t-200", "brief": "UPI enrichment", "repo_ref": ""},
            headers={"X-RR-Token": make_token()},
        )
    assert res.status_code == 200
    frames = parse_sse_frames(res.text)
    assert frames, "No SSE frames received"
    assert frames[0]["type"] == "message.delta"


# 3. Stream 401 with no token
@pytest.mark.asyncio
async def test_stream_401_no_token():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.post(
            "/agents/stream",
            json={"thread_id": "t-401", "brief": "test", "repo_ref": ""},
        )
    assert res.status_code == 401


# 4. Resume emits card.updated then checkpoint.created
@pytest.mark.asyncio
async def test_resume_emits_card_updated_then_checkpoint():
    token = make_token()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Create thread first so graph state exists
        await client.post(
            "/agents/stream",
            json={"thread_id": "t-resume", "brief": "UPI enrichment", "repo_ref": ""},
            headers={"X-RR-Token": token},
        )
        res = await client.post(
            "/agents/resume",
            json={"thread_id": "t-resume", "section": "task_details", "action": "accept"},
            headers={"X-RR-Token": token},
        )
    assert res.status_code == 200
    frames = parse_sse_frames(res.text)
    types = [f["type"] for f in frames]
    assert types[0] == "card.updated"
    assert "checkpoint.created" in types


# 4b. NLP follow-up: free-text message revises the current card without accepting it
@pytest.mark.asyncio
async def test_followup_message_revises_card_and_reinterrupts():
    token = make_token()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        await client.post(
            "/agents/stream",
            json={"thread_id": "t-followup", "brief": "UPI enrichment", "repo_ref": ""},
            headers={"X-RR-Token": token},
        )
        res = await client.post(
            "/agents/resume",
            json={"thread_id": "t-followup", "section": "task_details", "action": "message",
                  "text": "shorten the title"},
            headers={"X-RR-Token": token},
        )
    assert res.status_code == 200
    frames = parse_sse_frames(res.text)
    types = [f["type"] for f in frames]
    # Agent replies in prose, then the revised card comes down
    assert types[0] == "message.delta"
    updated = next(f for f in frames if f["type"] == "card.updated")
    assert updated["section"] == "task_details"
    assert "(revised)" in updated["card"]["fields"][0]["value"]  # _MockLLM tweaks the first field
    assert updated["card"]["accepted"] is False  # revision does NOT auto-accept
    # The same section comes back up for review
    interrupt = next(f for f in frames if f["type"] == "interrupt")
    assert interrupt["section"] == "task_details"


# 5. All stream events parse cleanly through the AgentEvent discriminated union
@pytest.mark.asyncio
async def test_stream_events_parse():
    from pydantic import TypeAdapter
    ta = TypeAdapter(AgentEvent)
    collected = []
    async for item in stream_events("t-parse", "UPI enrichment", ""):
        raw = json.loads(item["data"])
        parsed = ta.validate_python(raw)
        assert hasattr(parsed, "type")
        collected.append(parsed)
    assert len(collected) > 0
    assert collected[0].type == "message.delta"


# 6. M3: real token usage from the (mock) LLM response flows into context.usage
@pytest.mark.asyncio
async def test_stream_uses_real_token_metadata():
    from pydantic import TypeAdapter
    ta = TypeAdapter(AgentEvent)
    usage_events = []
    async for item in stream_events("t-tokens", "UPI enrichment", ""):
        parsed = ta.validate_python(json.loads(item["data"]))
        if parsed.type == "context.usage":
            usage_events.append(parsed)
    assert usage_events
    assert usage_events[-1].usage.live_tokens == 400  # _MOCK_USAGE["total_tokens"] in graph.py


# 7. M3: auto-compact folds older turns and emits state.compacted mid-flow
@pytest.mark.asyncio
async def test_auto_compact_fires_state_compacted():
    token = make_token()
    thread_id = "t-compact"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        await client.post(
            "/agents/stream",
            json={"thread_id": thread_id, "brief": "UPI enrichment", "repo_ref": "", "auto_compact": True},
            headers={"X-RR-Token": token},
        )
        seen_types = []
        for section in RR_SECTIONS:
            res = await client.post(
                "/agents/resume",
                json={"thread_id": thread_id, "section": section, "action": "accept", "auto_compact": True},
                headers={"X-RR-Token": token},
            )
            seen_types += [f["type"] for f in parse_sse_frames(res.text)]
    assert "state.compacted" in seen_types


# 8. M3: auto-compact off means no compaction, no matter how long the transcript gets
@pytest.mark.asyncio
async def test_auto_compact_disabled_skips_compaction():
    token = make_token()
    thread_id = "t-no-compact"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        await client.post(
            "/agents/stream",
            json={"thread_id": thread_id, "brief": "UPI enrichment", "repo_ref": "", "auto_compact": False},
            headers={"X-RR-Token": token},
        )
        seen_types = []
        for section in RR_SECTIONS:
            res = await client.post(
                "/agents/resume",
                json={"thread_id": thread_id, "section": section, "action": "accept", "auto_compact": False},
                headers={"X-RR-Token": token},
            )
            seen_types += [f["type"] for f in parse_sse_frames(res.text)]
    assert "state.compacted" not in seen_types



# 9. M5: accepting all sections routes to the three parallel approval stages before done
@pytest.mark.asyncio
async def test_all_sections_accepted_routes_to_approvals():
    token = make_token()
    thread_id = "t-approvals"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        await client.post(
            "/agents/stream",
            json={"thread_id": thread_id, "brief": "UPI enrichment", "repo_ref": ""},
            headers={"X-RR-Token": token},
        )
        frames = []
        for section in RR_SECTIONS:
            res = await client.post(
                "/agents/resume",
                json={"thread_id": thread_id, "section": section, "action": "accept"},
                headers={"X-RR-Token": token},
            )
            frames = parse_sse_frames(res.text)  # only the final resume should carry approvals.routed
    types = [f["type"] for f in frames]
    assert "approvals.routed" in types
    assert types.index("approvals.routed") < types.index("done")
    stages = next(f["stages"] for f in frames if f["type"] == "approvals.routed")
    assert {s["name"] for s in stages} == {"Privacy", "RR Team", "TOPs"}
    assert all(s["state"] in ("approved", "flagged") for s in stages)


# 10. M5: stage nodes flag based on drafted card content, not just rubber-stamp approve
def test_privacy_stage_flags_unsafeguarded_pii():
    from graph import privacy_stage_node

    cards = [{"section": "use_case", "fields": [{"key": "use_case", "value": "Process customer PII for analytics."}]}]
    assert privacy_stage_node({"cards": cards})["approval_stages"][0]["state"] == "flagged"

    safe_cards = [{"section": "use_case", "fields": [{"key": "use_case", "value": "Process anonymized PII for analytics."}]}]
    assert privacy_stage_node({"cards": safe_cards})["approval_stages"][0]["state"] == "approved"


def test_tops_stage_flags_manual_deployment():
    from graph import tops_stage_node

    manual = [{"section": "deployment", "fields": [{"key": "deployment_type", "value": "Manual"}]}]
    assert tops_stage_node({"cards": manual})["approval_stages"][0]["state"] == "flagged"

    automated = [{"section": "deployment", "fields": [{"key": "deployment_type", "value": "Automated (CI/CD)"}]}]
    assert tops_stage_node({"cards": automated})["approval_stages"][0]["state"] == "approved"


# 11. M6: RS256 verification path — accepts a key pair-signed token, rejects an HS256 one under it
def test_rs256_verification_path(monkeypatch):
    import app as app_module

    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_pem = private_key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    private_pem = private_key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )

    monkeypatch.setattr(app_module, "_VERIFY_KEY", public_pem)
    monkeypatch.setattr(app_module, "_VERIFY_ALGORITHMS", ["RS256"])

    rs256_token = jwt.encode({"userId": "rs-user", "role": "developer"}, private_pem, algorithm="RS256")
    payload = app_module.verify_token(x_rr_token=rs256_token)
    assert payload["userId"] == "rs-user"

    hs256_token = make_token()
    with pytest.raises(Exception):
        app_module.verify_token(x_rr_token=hs256_token)


# 12. M6: rate limiting — requests beyond the per-user cap get a 429
@pytest.mark.asyncio
async def test_rate_limit_returns_429(monkeypatch):
    import app as app_module

    monkeypatch.setattr(app_module, "RATE_LIMIT_MAX", 3)
    token = make_token(user_id="rate-limit-test-user")
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        statuses = []
        for i in range(4):
            res = await client.get(f"/agents/checkpoints/t-rl-{i}", headers={"X-RR-Token": token})
            statuses.append(res.status_code)
    assert statuses[:3] == [200, 200, 200]
    assert statuses[3] == 429


# 13. M6: thread isolation — a different user can't read or resume someone else's thread
@pytest.mark.asyncio
async def test_thread_isolation_denies_other_user():
    owner_token = make_token(user_id="owner-user")
    intruder_token = make_token(user_id="intruder-user")
    thread_id = "t-isolated"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        await client.post(
            "/agents/stream",
            json={"thread_id": thread_id, "brief": "UPI enrichment", "repo_ref": ""},
            headers={"X-RR-Token": owner_token},
        )
        checkpoints_res = await client.get(
            f"/agents/checkpoints/{thread_id}", headers={"X-RR-Token": intruder_token}
        )
        resume_res = await client.post(
            "/agents/resume",
            json={"thread_id": thread_id, "section": "task_details", "action": "accept"},
            headers={"X-RR-Token": intruder_token},
        )
    assert checkpoints_res.status_code == 403
    assert resume_res.status_code == 403


# 14. Conversational chat endpoint — returns reply/page/fields JSON (mock mode)
@pytest.mark.asyncio
async def test_chat_returns_reply_page_fields():
    token = make_token(user_id="chat-user")
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.post(
            "/agents/chat",
            json={
                "thread_id": "t-chat",
                "messages": [{"role": "user", "text": "hi"}],
                "form_state": {"title": "", "eta": ""},
                "page": "rr-form",
            },
            headers={"X-RR-Token": token},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["reply"]
    assert body["page"] in ("rr-form", "rr-document")
    assert isinstance(body["fields"], dict)


# 15. Chat endpoint requires auth
@pytest.mark.asyncio
async def test_chat_401_no_token():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.post(
            "/agents/chat",
            json={"thread_id": "t-chat-noauth", "messages": [], "form_state": {}, "page": "rr-form"},
        )
    assert res.status_code == 401


# 16. Validation endpoint — returns reply/recommendation/findings JSON (mock mode)
@pytest.mark.asyncio
async def test_validate_returns_findings():
    token = make_token(user_id="validate-user")
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.post(
            "/agents/validate",
            json={
                "thread_id": "t-validate",
                "reviewer_role": "rr-team",
                "form_state": {"title": "UPI Enrichment", "eta": ""},
                "message": "validate all",
            },
            headers={"X-RR-Token": token},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["reply"]
    assert body["recommendation"] in ("approve", "request-changes", "reject")
    assert isinstance(body["findings"], list)
    for finding in body["findings"]:
        assert finding["severity"] in ("blocker", "warning", "info")
        assert finding["page"] in ("identifiers", "rr-form", "source-approval", "rr-document")
