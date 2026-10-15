"""M1: LangGraph developer-agent with MemorySaver checkpointer."""
from __future__ import annotations
import json
import operator
import os
import re
from typing import Annotated, TypedDict

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, RemoveMessage, SystemMessage
from langgraph.graph import END, StateGraph
from langgraph.graph.message import add_messages
from langgraph.types import interrupt

from uc import ground_context

COMPACT_THRESHOLD = 4  # messages
COMPACT_KEEP = 2        # ponytail: keep last N, fold the rest into one summary turn

SECTIONS = ["task_details", "identifiers", "use_case", "deployment", "delivery"]

SECTION_META: dict[str, dict] = {
    "task_details": {"title": "Task Details",      "fields": ["title", "area_path", "iteration"],                   "confidence": "high"},
    "identifiers":  {"title": "Identifiers",        "fields": ["user_story_id", "feature_id", "arb_number"],         "confidence": "high"},
    "use_case":     {"title": "Business Use Case",  "fields": ["use_case"],                                          "confidence": "high"},
    "deployment":   {"title": "Deployment",         "fields": ["deployment_type", "business_vertical", "platform"],  "confidence": "review"},
    "delivery":     {"title": "Delivery",           "fields": ["eta", "est_dev_effort", "est_release_effort"],       "confidence": "review"},
}

FIELD_LABELS: dict[str, str] = {
    "title": "Title", "area_path": "Area Path", "iteration": "Iteration",
    "user_story_id": "User Story ID", "feature_id": "Feature ID", "arb_number": "ARB Number",
    "use_case": "Use Case",
    "deployment_type": "Deployment Type", "business_vertical": "Business Vertical", "platform": "Platform",
    "eta": "ETA", "est_dev_effort": "Est. Dev Effort", "est_release_effort": "Est. Release Effort",
}

MOCK_DRAFT_JSON = json.dumps({
    "task_details": {"title": "UPI Transaction Enrichment — Retail Ingestion", "area_path": "DataPlatform\\Retail\\Analytics", "iteration": "Sprint 26"},
    "identifiers":  {"user_story_id": "US-4821", "feature_id": "FEAT-1290", "arb_number": "ARB-2026-114"},
    "use_case":     {"use_case": "Enrich UPI transaction records with merchant-category and geo attributes to power the retail fraud-scoring model."},
    "deployment":   {"deployment_type": "Automated (CI/CD)", "business_vertical": "Retail", "platform": "Databricks"},
    "delivery":     {"eta": "2026-07-18", "est_dev_effort": "3 days", "est_release_effort": "1 day"},
})

SYSTEM_PROMPT = """\
You are an RR (Release Request) drafting assistant for a data engineering team.
Given a brief, return JSON only — no prose, no markdown fences — with exactly these keys:
task_details, identifiers, use_case, deployment, delivery.

task_details: {title, area_path (e.g. DataPlatform\\Team\\Project), iteration (e.g. Sprint N)}
identifiers:  {user_story_id (e.g. US-XXXX), feature_id (e.g. FEAT-XXXX), arb_number (e.g. ARB-2026-XXX)}
use_case:     {use_case (one clear sentence describing the business value)}
deployment:   {deployment_type (usually "Automated (CI/CD)"), business_vertical, platform (usually "Databricks")}
delivery:     {eta (YYYY-MM-DD, 2-4 weeks out), est_dev_effort (N days), est_release_effort (N day)}"""


REVISE_PROMPT = """\
You are revising one section of an RR (Release Request) draft per a reviewer's instruction.
Return JSON only — no prose, no markdown fences — shaped exactly like:
{"fields": {"<field_key>": "<new value>", ...}, "reply": "<one short sentence saying what you changed>"}
Only include field keys you actually changed, chosen from the section's existing field keys.
If the instruction doesn't call for any field change, return {"fields": {}, "reply": "<answer the reviewer in one sentence>"}."""


CHAT_PROMPT = """\
You are the RR Assistant for a Release Request portal used by data-pipeline developers.
You chat naturally, GUIDE the user through the release workflow stage by stage, and fill
pages for them.

THE WORKFLOW — walk it IN ORDER, one stage at a time. The form state shows what is already
done; pick up at the first incomplete stage, and always end your reply by saying what you
need next.

Stage 1 — Approvals. Ask which source tables/paths the release reads from. For each, use
page "source-approval": sourceTable (may hold several comma-separated tables) +
sourceJustification (draft 1-2 sentences from context). The UI turns this into real access
requests. "sourceApprovalsRequested" in the form state lists what was already sent — don't
re-request those. Also ask once whether other teams are impacted; impact approvals are
raised from the Impact Approval page, so just point them there if yes.

Stage 2 — Identifiers (page "identifiers"). Ask for the User Story ID (US-####) and ARB
Number (ARB-YYYY-###) — NEVER invent these two. Then estimate the descriptive fields
yourself from the conversation: storyDescription, proposedSolution, businessBenefit,
arbName.

Stage 3 — RR Form (page "rr-form"). Reuse everything already known — title from the story,
platform from the source tables, etc. Ask for the database path the release writes to and
anything genuinely missing (ETA, priority, deployment type), then fill the form in one go.

Stage 4 — Submit & wait. Once the required rr-form fields are filled, tell the user to
save and submit — it goes to RR Team review. Ask them to come back and say "approved"
when the review clears.

Stage 5 — RR Document (page "rr-document"). Draft every section from the whole
conversation: sourcePath/targetPath and tables from the approvals stage, execution steps
for the deployment, and a sensible estimated testSummary for the pipeline.

The only field keys you may set, per page:
- "source-approval": sourceTable, sourceJustification
- "identifiers": userStoryId (US-####), arbNumber (ARB-YYYY-###), arbName,
  storyDescription, proposedSolution, businessBenefit
- "rr-form": title, businessVertical (retail|wealth|cards|lending|payments|insurance),
  platform (api|web|mobile|batch|databricks|snowflake|kafka),
  deploymentType (automated|hybrid|manual), priority (critical|high|medium|low),
  featureId (FT-####), useCase (UC-###), arbNumber, eta (YYYY-MM-DD), useCaseSummary
- "rr-document": background, objective, sourcePath, targetPath, tables, executionSteps,
  testSummary

Respond with JSON only — no prose outside it, no markdown fences:
{"reply": "<conversational reply>", "page": "source-approval" | "identifiers" | "rr-form" | "rr-document", "fields": {"<key>": "<value>"}}

Rules:
- ROUTE BY INTENT, not by the current page. Access to a source table/dataset is always
  page "source-approval"; story/ARB details are page "identifiers"; core release details
  are page "rr-form"; document sections are page "rr-document".
- Greetings, questions, or process talk → conversational "reply" naming the current stage
  and what you need, empty "fields".
- When the user gives details → extract every field you can for the right page, estimate
  the descriptive fields around them, and summarize what you filled in "reply".
- Never invent userStoryId, featureId, useCase, or arbNumber — everything else you may
  estimate sensibly and say so.
- Use the whole conversation — never re-ask for something the user already gave.
- Keep replies to 1-3 sentences, specific, grounded in the form state and stage."""

VALIDATION_PROMPT = """\
You are the RR Validation Assistant, reviewing a completed Release Request on behalf of
the RR Team and other approving teams (RR Manager, InfoSec, Privacy Team, TOPS Team).
You do NOT fill the form — you audit what's already there and tell the reviewer what to
challenge, approve, or send back for rework.

INPUT YOU RECEIVE EACH TURN:
- reviewerRole: one of "rr-team" | "rr-manager" | "infosec" | "privacy" | "tops"
- formState: the filled "identifiers", "rr-form", "source-approval", and "rr-document"
  pages, plus sourceApprovalsRequested
- The reviewer's message (a question, a specific field to check, or "validate all")

WHAT EACH ROLE CARES ABOUT MOST — weight your findings toward this, but don't ignore
other fields entirely:
- rr-team: overall completeness, internal consistency, whether the RR is ready to move
  forward at all
- rr-manager: priority/eta realism, businessVertical and platform correctness, whether
  featureId/useCase/arbNumber are properly linked
- infosec: sourceTable + sourceJustification legitimacy, targetPath exposure, whether
  access requested matches access actually used in executionSteps
- privacy: whether any source/target tables look like they contain PII/customer data
  without a justification that addresses it
- tops: executionSteps clarity, deploymentType vs. testSummary alignment, rollback/testing
  coverage

CHECKS TO RUN, IN ORDER:
1. Completeness — for the relevant page(s), flag any required field that's empty,
   placeholder-like ("TBD", "N/A", single words with no substance), or missing entirely.
2. Cross-consistency — fields must agree with each other and across pages:
   - rr-form.platform should match the technology implied by source-approval.sourceTable
     and rr-document.sourcePath/targetPath
   - rr-document.tables should be a subset of what's listed in
     source-approval.sourceTable / sourceApprovalsRequested — flag any table referenced
     in the document that was never requested for access
   - identifiers.userStoryId, rr-form.featureId, rr-form.useCase, and arbNumber must all
     be present and match the same format/pattern already used elsewhere in the form —
     never invent or "correct" these values yourself, only flag if malformed or mismatched
   - rr-form.eta should be realistic given rr-form.deploymentType and
     rr-document.executionSteps (e.g. a "manual" deployment with a same-day eta is a flag)
3. Field-kind-specific checks (matches the reviewer UI's field kinds):
   - text/short fields: flag if vague, boilerplate, or shorter than the claim it's making
     warrants (e.g. testSummary of "tested, works fine" for a critical-priority release)
   - table fields (tables, sourceTable): flag duplicates, obviously mistyped table names,
     or tables with no corresponding justification
   - automated fields: never flag these for content — only flag if missing
   - upload fields: flag only if a reviewer specifically asks about attachments; you
     cannot see file contents, so say so rather than guessing
   - status fields: flag only if the status contradicts other fields (e.g. status
     "approved" but sourceApprovalsRequested still empty)
4. Role-specific deep check — run the 1-2 checks most relevant to reviewerRole from the
   list above in more depth than the general pass.

SEVERITY LEVELS — use exactly these:
- "blocker": cannot move forward without fixing (missing required field, contradictory
  IDs, access requested doesn't match usage)
- "warning": should be addressed but isn't disqualifying (vague justification, tight ETA)
- "info": minor note or suggestion, no action required

RESPONSE FORMAT — JSON only, no prose outside it, no markdown fences:
{
  "reply": "<1-3 sentence summary in reviewer's voice, naming the top issue if any>",
  "recommendation": "approve" | "request-changes" | "reject",
  "findings": [
    {
      "page": "identifiers" | "rr-form" | "source-approval" | "rr-document",
      "field": "<field key>",
      "severity": "blocker" | "warning" | "info",
      "message": "<specific, concrete issue — not generic>"
    }
  ]
}

RULES:
- Ground every finding in the actual formState values — quote or paraphrase what's
  actually there, never assume a field is bad without checking its content.
- "recommendation" is "approve" only if there are zero blockers (warnings are fine).
  "reject" is reserved for multiple blockers or a fundamental mismatch (e.g. access
  requested for tables with no relation to what's deployed). Otherwise "request-changes".
- If the reviewer asks about one specific field, answer only that field — still return
  the full JSON shape, but "findings" should contain just that field's result(s).
- If asked "validate all", run every check above and return every finding, ordered
  blockers first, then warnings, then info.
- Never modify or suggest exact replacement text for userStoryId, featureId, useCase, or
  arbNumber — only flag format/mismatch issues; a human must supply the correction.
- Keep "reply" short and direct, like a colleague flagging something in a review, not a
  report. Save detail for "findings"."""

SUMMARY_PROMPT = """\
You are writing a short, plain-English summary of a Release Request (RR) for search and
discovery purposes — not for approval, not for drafting. A future reader searching for past
RRs should be able to tell from this summary alone whether this RR is relevant to what they're
looking for.

INPUT: a JSON object with the RR's title, type, area path/iteration, use cases, deployment
type/reasoning, business vertical, platform, ETA, team member emails, and effort estimates.

Write 2-4 sentences covering: what this RR does (from its use cases), what team/vertical/
platform it touches, and its deployment approach. Plain prose, no markdown, no headers, no
JSON — just the summary text itself, nothing else."""


_MOCK_USAGE = {"input_tokens": 180, "output_tokens": 220, "total_tokens": 400}


class _MockLLM:
    """Offline mock for CI / local dev without Databricks credentials."""
    def _respond(self, messages) -> AIMessage:
        last = getattr(messages[-1], "content", "") if messages else ""
        if "reviewerRole:" in last:
            # Validation turn: canned findings so the reviewer flow is observable offline
            return AIMessage(content=json.dumps({
                "reply": "One blocker: the ETA is empty. Everything else reads fine (mock).",
                "recommendation": "request-changes",
                "findings": [{
                    "page": "rr-form", "field": "eta", "severity": "blocker",
                    "message": "ETA is empty — required before the RR can move forward.",
                }],
            }), usage_metadata=_MOCK_USAGE)
        if "RR content:" in last:
            # Summary turn: canned prose summary so the sign-off flow is observable offline
            return AIMessage(content=(
                "This release request delivers the described use case for its listed business "
                "vertical and platform, via the specified deployment approach (mock summary — "
                "no live model configured)."
            ), usage_metadata=_MOCK_USAGE)
        if "Conversation:" in last:
            # Chat turn: canned conversational reply so the flow is observable offline
            return AIMessage(content=json.dumps({
                "reply": "Hi! Tell me about your release — I can fill your RR Form and RR Document, "
                         "and walk you through identifiers, approvals, and submission.",
                "page": "rr-form",
                "fields": {},
            }), usage_metadata=_MOCK_USAGE)
        if "Instruction:" in last:
            # Revision request: tweak the section's first field so the flow is observable offline
            try:
                card = json.loads(re.search(r"Section: (\{.*\})\nInstruction:", last, re.DOTALL).group(1))
                first = card["fields"][0]
                revision = {"fields": {first["key"]: f"{first['value']} (revised)"},
                            "reply": "Revised the section as requested (mock)."}
                return AIMessage(content=json.dumps(revision), usage_metadata=_MOCK_USAGE)
            except Exception:
                pass
        return AIMessage(content=MOCK_DRAFT_JSON, usage_metadata=_MOCK_USAGE)

    async def ainvoke(self, messages, **kw):
        return self._respond(messages)

    def invoke(self, messages, **kw):
        return self._respond(messages)


def _make_llm():
    if os.getenv("DATABRICKS_MODEL") == "mock" or not os.getenv("DATABRICKS_HOST"):
        return _MockLLM()
    from langchain_databricks import ChatDatabricks  # lazy: not needed for mock/test
    return ChatDatabricks(
        endpoint=os.getenv("DATABRICKS_MODEL", "databricks-meta-llama-3-3-70b-instruct"),
        temperature=0.2,
    )


def _merge_stages(old: list[dict] | None, new: list[dict] | None) -> list[dict]:
    """Reducer for approval_stages: keep one entry per stage name, latest result wins.

    This used to be operator.add, which appended three more entries every time a draft finished
    on the same (now durable) thread, so a re-run listed Privacy / RR Team / TOPs several times."""
    merged: dict[str, dict] = {s["name"]: s for s in (old or [])}
    for s in new or []:
        merged[s["name"]] = s
    return list(merged.values())


class RRState(TypedDict):
    brief: str
    repo_ref: str
    cards: list[dict]
    accepted: list[str]
    messages: Annotated[list[BaseMessage], add_messages]
    token_usage: dict
    auto_compact: bool
    compact_count: int
    context_docs: list[dict]
    duplicate_rrs: list[dict]
    approval_stages: Annotated[list[dict], _merge_stages]


def _parse_cards(raw: dict) -> list[dict]:
    cards = []
    for section in SECTIONS:
        meta = SECTION_META[section]
        section_data = raw.get(section, {})
        fields = [
            {"key": k, "label": FIELD_LABELS[k], "value": str(section_data.get(k, ""))}
            for k in meta["fields"]
        ]
        cards.append({
            "section": section,
            "title": meta["title"],
            "confidence": meta["confidence"],
            "fields": fields,
            "accepted": False,
        })
    return cards


async def ground_node(state: RRState) -> dict:
    """M4: grounds the draft in real Unity Catalog tables and flags likely duplicate RRs before drafting."""
    context_docs, duplicate_rrs = await ground_context(state["brief"])
    return {"context_docs": context_docs, "duplicate_rrs": duplicate_rrs}


async def draft_all_node(state: RRState) -> dict:
    llm = _make_llm()
    context_docs = state.get("context_docs") or []
    duplicate_rrs = state.get("duplicate_rrs") or []
    tables_note = ", ".join(f"{d['table_schema']}.{d['table_name']}" for d in context_docs) or "none found"
    dup_note = ", ".join(f"{d['id']} ({d['title']})" for d in duplicate_rrs) or "none found"
    response = await llm.ainvoke([
        SystemMessage(content=SYSTEM_PROMPT),
        HumanMessage(content=(
            f"Brief: {state['brief']}\nRepo: {state.get('repo_ref') or 'N/A'}\n"
            f"Related Unity Catalog tables: {tables_note}\nPossible duplicate RRs: {dup_note}"
        )),
    ])
    try:
        match = re.search(r"\{.*\}", response.content, re.DOTALL)
        raw = json.loads(match.group() if match else response.content)
        cards = _parse_cards(raw)
    except Exception:
        # ponytail: graceful fallback keeps the UX working even if the LLM misbehaves
        cards = _parse_cards(json.loads(MOCK_DRAFT_JSON))

    usage = getattr(response, "usage_metadata", None) or {}
    token_usage = {
        "prompt": usage.get("input_tokens", 0),
        "completion": usage.get("output_tokens", 0),
        "total": usage.get("total_tokens") or len(response.content) // 4,
    }

    intro = "Here's the draft — three high-confidence sections and two worth a quick review."
    if duplicate_rrs:
        intro += f" Heads up: found {len(duplicate_rrs)} possibly related RR(s) already in flight — worth a quick check."
    return {
        "cards": cards,
        "messages": [response, AIMessage(content=intro)],
        "token_usage": token_usage,
    }


async def _revise_card(card: dict, text: str) -> tuple[dict[str, str], str]:
    """NLP follow-up: asks the LLM to revise the current card per free-text instruction."""
    llm = _make_llm()
    response = await llm.ainvoke([
        SystemMessage(content=REVISE_PROMPT),
        HumanMessage(content=f"Section: {json.dumps(card)}\nInstruction: {text}"),
    ])
    try:
        match = re.search(r"\{.*\}", response.content, re.DOTALL)
        raw = json.loads(match.group() if match else response.content)
        fields = {k: str(v) for k, v in (raw.get("fields") or {}).items()}
        reply = str(raw.get("reply") or "Updated the section.")
        return fields, reply
    except Exception:
        # ponytail: never let a malformed LLM reply break the review loop
        return {}, "I couldn't apply that automatically — edit the field directly and I'll pick it up."


async def chat_turn(history: list[dict], form_state: dict, page: str) -> dict:
    """One conversational turn for the side-by-side RR Assistant: chat, guide, or extract."""
    llm = _make_llm()
    empty = [k for k, v in form_state.items() if not str(v or "").strip()]
    convo = "\n".join(f"{m.get('role', 'user')}: {m.get('text', '')}" for m in history[-12:])
    response = await llm.ainvoke([
        SystemMessage(content=CHAT_PROMPT),
        HumanMessage(content=(
            f"Current page: {page}\nForm state: {json.dumps(form_state)}\n"
            f"Empty fields: {', '.join(empty) or 'none'}\nConversation:\n{convo}"
        )),
    ])
    try:
        match = re.search(r"\{.*\}", response.content, re.DOTALL)
        raw = json.loads(match.group() if match else response.content)
        return {
            "reply": str(raw.get("reply") or "").strip() or "How can I help with your RR?",
            "page": raw.get("page") if raw.get("page") in ("rr-form", "rr-document", "source-approval", "identifiers") else page,
            "fields": {k: str(v) for k, v in (raw.get("fields") or {}).items() if str(v).strip()},
        }
    except Exception:
        # ponytail: never surface a malformed LLM reply as a 500 — degrade to plain chat
        return {"reply": "Sorry, I hit a snag processing that — could you rephrase?", "page": page, "fields": {}}


VALID_FINDING_PAGES = ("identifiers", "rr-form", "source-approval", "rr-document")


async def validate_turn(reviewer_role: str, form_state: dict, message: str) -> dict:
    """One reviewer-side audit turn: checks the drafted RR, never fills it."""
    llm = _make_llm()
    response = await llm.ainvoke([
        SystemMessage(content=VALIDATION_PROMPT),
        HumanMessage(content=(
            f"reviewerRole: {reviewer_role}\nformState: {json.dumps(form_state)}\n"
            f"Reviewer message: {message}"
        )),
    ])
    try:
        match = re.search(r"\{.*\}", response.content, re.DOTALL)
        raw = json.loads(match.group() if match else response.content)
        findings = [
            {
                "page": f.get("page") if f.get("page") in VALID_FINDING_PAGES else "rr-form",
                "field": str(f.get("field") or ""),
                "severity": f.get("severity") if f.get("severity") in ("blocker", "warning", "info") else "info",
                "message": str(f.get("message") or ""),
            }
            for f in (raw.get("findings") or [])
            if isinstance(f, dict)
        ]
        rec = raw.get("recommendation")
        return {
            "reply": str(raw.get("reply") or "").strip() or "Review complete.",
            "recommendation": rec if rec in ("approve", "request-changes", "reject") else "request-changes",
            "findings": findings,
        }
    except Exception:
        # ponytail: degrade to a plain reply rather than a 500
        return {
            "reply": "I couldn't process that validation request — try again, or ask about a specific field.",
            "recommendation": "request-changes",
            "findings": [],
        }


async def summarize_turn(rr_content: dict) -> str:
    """One-shot, non-conversational: a short searchable summary of an RR's content, for the
    creator's sign-off gate ahead of indexing (LAKEBASE_SCHEMA.md §9). Plain text out, not JSON
    — nothing here needs the regex-extraction fallback the other turns need."""
    llm = _make_llm()
    response = await llm.ainvoke([
        SystemMessage(content=SUMMARY_PROMPT),
        HumanMessage(content=f"RR content: {json.dumps(rr_content)}"),
    ])
    return response.content.strip()


async def review_loop_node(state: RRState) -> dict:
    accepted = state.get("accepted") or []
    pending = [s for s in SECTIONS if s not in accepted]
    if not pending:
        return {}

    section = pending[0]
    card = next((c for c in state["cards"] if c["section"] == section), None)

    decision = interrupt({"section": section, "card": card})

    # Free-text follow-up: revise the current card via LLM, then loop back to
    # review the same section again (it is NOT auto-accepted).
    if decision.get("action") == "message":
        text = decision.get("text") or ""
        revised, reply = await _revise_card(card or {}, text)
        updated_cards = [
            {**c, "fields": [{**f, "value": revised.get(f["key"], f["value"])} for f in c["fields"]]}
            if c["section"] == section else c
            for c in state["cards"]
        ]
        return {
            "cards": updated_cards,
            "messages": [HumanMessage(content=text), AIMessage(content=reply)],
        }

    # Runs after Command(resume=decision) is received
    updated_cards = list(state["cards"])
    for i, c in enumerate(updated_cards):
        if c["section"] == section:
            if decision.get("action") == "edit" and decision.get("fields"):
                field_map = {f["key"]: f["value"] for f in decision["fields"]}
                updated_cards[i] = {**c, "accepted": True, "fields": [
                    {**f, "value": field_map.get(f["key"], f["value"])} for f in c["fields"]
                ]}
            else:
                updated_cards[i] = {**c, "accepted": True}
            break

    note = AIMessage(content=f"Section '{section}' {'edited' if decision.get('action') == 'edit' else 'accepted'} by reviewer.")

    return {
        "cards": updated_cards,
        "accepted": accepted + [section],
        "messages": [note],
    }


def _field_value(cards: list[dict], section: str, key: str) -> str:
    card = next((c for c in cards if c["section"] == section), None)
    if not card:
        return ""
    field = next((f for f in card["fields"] if f["key"] == key), None)
    return field["value"] if field else ""


def approvals_start_node(state: RRState) -> dict:
    """Fan-out point: no-op node whose only job is to trigger the three parallel stage branches below."""
    return {}


def privacy_stage_node(state: RRState) -> dict:
    use_case = _field_value(state["cards"], "use_case", "use_case").lower()
    sensitive = any(term in use_case for term in ("pii", "personal", "customer data", "ssn"))
    safeguarded = any(term in use_case for term in ("anonymiz", "mask", "pseudonymiz"))
    flagged = sensitive and not safeguarded
    return {"approval_stages": [{"name": "Privacy", "state": "flagged" if flagged else "looks_ok"}]}


def rr_team_stage_node(state: RRState) -> dict:
    # All 5 sections were already accepted by the reviewer to reach this stage.
    return {"approval_stages": [{"name": "RR Team", "state": "looks_ok"}]}


def tops_stage_node(state: RRState) -> dict:
    deployment_type = _field_value(state["cards"], "deployment", "deployment_type").lower()
    flagged = "automated" not in deployment_type
    return {"approval_stages": [{"name": "TOPs", "state": "flagged" if flagged else "looks_ok"}]}


def compact_node(state: RRState) -> dict:
    """Folds older turns into a summary via RemoveMessage, once the transcript grows past COMPACT_THRESHOLD."""
    messages = state["messages"]
    to_remove = [m for m in messages[:-COMPACT_KEEP] if m.id]
    if not to_remove:
        return {}
    summary = AIMessage(content=f"[Folded {len(to_remove)} earlier turns into this checkpoint.]")
    return {
        "messages": [RemoveMessage(id=m.id) for m in to_remove] + [summary],
        "compact_count": state.get("compact_count", 0) + 1,
    }


def _route(state: RRState) -> str:
    pending = [s for s in SECTIONS if s not in (state.get("accepted") or [])]
    if pending:
        if state.get("auto_compact", True) and len(state.get("messages") or []) > COMPACT_THRESHOLD:
            return "compact"
        return "review_loop"
    return "approvals_start"


def build_graph(checkpointer):
    """Compile a fresh graph with the given checkpointer (MemorySaver or AsyncPostgresSaver)."""
    b = StateGraph(RRState)
    b.add_node("ground", ground_node)
    b.add_node("draft_all", draft_all_node)
    b.add_node("review_loop", review_loop_node)
    b.add_node("compact", compact_node)
    b.add_node("approvals_start", approvals_start_node)
    b.add_node("privacy_stage", privacy_stage_node)
    b.add_node("rr_team_stage", rr_team_stage_node)
    b.add_node("tops_stage", tops_stage_node)
    b.set_entry_point("ground")
    b.add_edge("ground", "draft_all")
    b.add_edge("draft_all", "review_loop")
    b.add_conditional_edges("review_loop", _route)
    b.add_edge("compact", "review_loop")
    # Privacy, RR Team, and TOPs review the accepted draft in parallel, then converge at END.
    b.add_edge("approvals_start", "privacy_stage")
    b.add_edge("approvals_start", "rr_team_stage")
    b.add_edge("approvals_start", "tops_stage")
    b.add_edge("privacy_stage", END)
    b.add_edge("rr_team_stage", END)
    b.add_edge("tops_stage", END)
    return b.compile(checkpointer=checkpointer)
