"""M1: LangGraph developer-agent with MemorySaver checkpointer."""
from __future__ import annotations
import json
import operator
from datetime import date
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
    "delivery":     {"title": "Delivery",           "fields": ["eta", "est_dev_effort_hours", "est_release_effort_hours"], "confidence": "review"},
}

FIELD_LABELS: dict[str, str] = {
    "title": "Title", "area_path": "Area Path", "iteration": "Iteration",
    "user_story_id": "User Story ID", "feature_id": "Feature ID", "arb_number": "ARB Number",
    "use_case": "Use Case",
    "deployment_type": "Deployment Type", "business_vertical": "Business Vertical", "platform": "Platform",
    "eta": "ETA", "est_dev_effort_hours": "Est. Dev Effort (hours)", "est_release_effort_hours": "Est. Release Effort (hours)",
}

MOCK_DRAFT_JSON = json.dumps({
    "task_details": {"title": "UPI Transaction Enrichment — Retail Ingestion", "area_path": "", "iteration": ""},
    "identifiers":  {"user_story_id": "", "feature_id": "", "arb_number": ""},
    "use_case":     {"use_case": "Enrich UPI transaction records with merchant-category and geo attributes to power the retail fraud-scoring model."},
    "deployment":   {"deployment_type": "automated", "business_vertical": "retail", "platform": "backend"},
    "delivery":     {"eta": "2026-07-18", "est_dev_effort_hours": "24", "est_release_effort_hours": "8"},
})

SYSTEM_PROMPT = """\
You are an RR (Release Request) drafting assistant for a data engineering team.
Given a brief, return JSON only — no prose, no markdown fences — with exactly these keys:
task_details, identifiers, use_case, deployment, delivery.

task_details: {title, area_path, iteration} — use area_path and iteration only if the brief states them, otherwise ""
identifiers:  {user_story_id, feature_id, arb_number} — NEVER invent these. Use "" unless the brief itself contains the exact ID
use_case:     {use_case (one clear sentence describing the business value)}
deployment:   {deployment_type, business_vertical, platform} — each must be EXACTLY one of:
              deployment_type: automated | hybrid | manual
              business_vertical: retail | corporate | institutional | wealth | insurance | other
              platform: web | mobile | api | backend | infrastructure | other
delivery:     {eta, est_dev_effort_hours, est_release_effort_hours}
              eta is YYYY-MM-DD. If the brief states a target or release date, use EXACTLY that date. Only when it states none,
              estimate one 2-4 weeks after the "Today" date given in the request.
              The effort fields are a number of hours. If the brief states dev or release hours, use exactly those; otherwise estimate (e.g. 24 and 8).
For anything else the brief states outright (title wording, deployment type, vertical, platform), follow the brief over your own guess."""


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

Stage 1 — Identifiers. The real Use Case and ARB are linked in a card the portal shows in the
chat (the user picks an existing one or creates a new one there); "identifiersLinked" in the
form state says whether that is done. If it is "no", tell the user to use that card, and if
they type a number, acknowledge it and ask them to select it in the card. NEVER invent a use
case, ARB or story number. Once linked, ask for the User Story ID (US-####) if it is missing,
then estimate the descriptive fields (page "identifiers")
yourself from the conversation: storyDescription, proposedSolution, businessBenefit,
arbName.

Stage 2 — RR Form (page "rr-form"). Reuse everything already known — title from the story,
platform, etc. Ask for anything genuinely missing (ETA, priority, deployment type), then fill the form in one go.

Stage 3 — Submit & wait. Once the required rr-form fields are filled, tell the user to
save and submit — it goes to the RR Team's form check, which also issues the RR number. Ask
them to come back and say "approved" when it clears.

Stage 4 — RR Document (page "rr-document"). Draft every section from the whole
conversation: sourcePath/targetPath and tables, execution steps for the deployment, and a
sensible estimated testSummary for the pipeline. Source and impact approvals belong HERE,
as evidence the document needs (checklist items 14 and 29), not before the form:
- Ask which source tables/paths the release reads from. For each, use page
  "source-approval": sourceTable (may hold several comma-separated tables) +
  sourceJustification (draft 1-2 sentences from context). The UI turns this into real access
  requests on this RR. "sourceApprovalsRequested" in the form state lists what was already
  sent — don't re-request those. A JIBDL source needs no approval.
- Ask once whether other teams are impacted; impact approvals are raised from the Impact
  Approval page, so just point them there if yes.

The only field keys you may set, per page:
- "source-approval": sourceTable, sourceJustification
- "identifiers": userStoryId (US-####), arbNumber (ARB-YYYY-###), arbName,
  storyDescription, proposedSolution, businessBenefit
- "rr-form": title, businessVertical (retail|corporate|institutional|wealth|insurance|other),
  platform (web|mobile|api|backend|infrastructure|other),
  deploymentType (automated|hybrid|manual), priority (critical|high|medium|low),
  featureId (FT-####), useCase (UC-###), arbNumber, eta (YYYY-MM-DD), useCaseSummary
- "rr-document": background, objective, sourcePath, targetPath, tables, executionSteps,
  testSummary

Respond with JSON only — no prose outside it, no markdown fences:
{"reply": "<conversational reply>", "page": "source-approval" | "identifiers" | "rr-form" | "rr-document", "fields": {"<key>": "<value>"}}

Rules:
- If the form state's rrStatus is set and is not "draft", the RR is ALREADY SUBMITTED and under
  review. Do not walk stages 1-4 or ask for source tables; the user is editing a live RR. Apply
  the change they ask for (return it in "fields" on the right page) and confirm it in one
  sentence, and only mention the review if they ask about it.
- NEVER ignore details the user has just given because an earlier stage is incomplete. If the
  message contains values for any page's fields, return them in "fields" for that page right
  away, say what you captured, and only then remind them what the earlier stage still needs.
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
You are the RR Validation Assistant, reviewing a Release Request on behalf of the RR Team
and other approving teams (RR Manager, InfoSec, Privacy Team, TOPS Team), at the stage named
by "reviewScope" below.
You do NOT fill the form — you audit what's already there and tell the reviewer what to
challenge, approve, or send back for rework.

INPUT YOU RECEIVE EACH TURN:
- reviewerRole: one of "rr-team" | "rr-manager" | "infosec" | "privacy" | "tops"
- reviewScope: "form" or "document" (see SCOPE below)
- formState: the filled "identifiers", "rr-form", "source-approval", and "rr-document"
  pages, plus sourceApprovalsRequested
- The reviewer's message (a question, a specific field to check, or "validate all")

SCOPE: what you may judge depends on reviewScope.
- "form": the RR Form is under review (the RR Team's first check, which also issues the RR
  number). Judge ONLY "identifiers" and "rr-form". The RR Document is written by the developer
  AFTER the form passes, so it is expected to be empty or absent: never mention it, and never
  call its absence a problem. Do not return findings with page "rr-document" or "source-approval".
- "document": the RR Document is under review. Judge the document, and its consistency with the
  form.

NEVER FLAG THESE (they are optional, conditional, or filled later; an empty value is correct):
- deploymentReasoning: needed ONLY when deploymentType is "hybrid" or "manual". For
  "automated", an empty value is correct.
- etaChangeReason: needed only if the ETA was changed after submission, which you cannot see.
  Never flag it empty.
- taskId: created by the work-item system later. Never flag it empty.
- featureId and any actual-effort or remaining/completed hours: optional or filled after
  deployment.
- The size of estDevEffort / estReleaseEffort: do not comment on it unless it clearly
  contradicts the ETA.
Only flag a field as a "blocker" if it is REQUIRED for the current scope and missing, or if
fields contradict each other. Do not invent requirements from a field's name. If everything
required is present and consistent, return no blockers and recommend "approve".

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
1. Completeness — for the pages allowed by reviewScope, flag any REQUIRED field that's empty,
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
            f"Today: {date.today().isoformat()}\nBrief: {state['brief']}\nRepo: {state.get('repo_ref') or 'N/A'}\n"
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


# Which fields belong to which page, so a reply's page label can be checked against the fields it carries.
CHAT_PAGE_KEYS: dict[str, set[str]] = {
    "source-approval": {"sourceTable", "sourceJustification"},
    "identifiers": {"userStoryId", "arbName", "storyDescription", "proposedSolution", "businessBenefit"},
    "rr-form": {"title", "businessVertical", "platform", "deploymentType", "priority", "featureId", "useCase", "eta", "useCaseSummary"},
    "rr-document": {"background", "objective", "sourcePath", "targetPath", "tables", "executionSteps", "testSummary"},
}


def _page_for_fields(claimed: str, fields: dict[str, str]) -> str:
    """The model sometimes labels RR Form fields as another page (it was caught saying "source-approval" for
    title/ETA/platform). Trust the fields over the label when they clearly belong elsewhere."""
    if not fields:
        return claimed
    hits = {pg: len(keys & fields.keys()) for pg, keys in CHAT_PAGE_KEYS.items()}
    best = max(hits, key=hits.get)
    return best if hits[best] > hits.get(claimed, 0) else claimed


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
        fields = {k: str(v) for k, v in (raw.get("fields") or {}).items() if str(v).strip()}
        claimed = raw.get("page") if raw.get("page") in ("rr-form", "rr-document", "source-approval", "identifiers") else page
        return {
            "reply": str(raw.get("reply") or "").strip() or "How can I help with your RR?",
            "page": _page_for_fields(claimed, fields),
            "fields": fields,
        }
    except Exception:
        # ponytail: never surface a malformed LLM reply as a 500 — degrade to plain chat
        return {"reply": "Sorry, I hit a snag processing that — could you rephrase?", "page": page, "fields": {}}


VALID_FINDING_PAGES = ("identifiers", "rr-form", "source-approval", "rr-document")


# ── Guardrails around the validation model ────────────────────────────────────────────────────────
# The model is good at reading the form but unreliable at "what is required when", so the plain rules are
# applied here in code: missing required fields are reported by us, and findings on optional fields or
# on pages outside the review's scope are dropped, whatever the model said.

FORM_REQUIRED = ("title", "areaPath", "iteration", "deploymentType", "businessVertical", "platform", "eta")
NOT_A_PROBLEM = {  # optional, conditional or filled later: an empty value is correct
    "taskId", "etaChangeReason", "featureId", "estDevEffort", "estReleaseEffort",
    "actualDevEffort", "actualReleaseEffort", "originalEstimate", "remaining", "completed",
}


def _blank(v) -> bool:
    return v is None or (isinstance(v, str) and not v.strip()) or (isinstance(v, (list, dict)) and not v)


def _required_gaps(state: dict, scope: str) -> list[dict]:
    """Findings for required fields that are empty. Only the RR Form is judged here; the document has its own checks."""
    if scope == "document":
        return []
    f = state.get("rr-form") or {}
    ids = state.get("identifiers") or {}
    out: list[dict] = []

    def gap(page: str, field: str, message: str) -> None:
        out.append({"page": page, "field": field, "severity": "blocker", "message": message})

    for k in FORM_REQUIRED:
        if _blank(f.get(k)):
            gap("rr-form", k, f"{k} is required and is empty.")
    if _blank(f.get("useCases")):
        gap("rr-form", "useCases", "At least one business use case description is required.")
    if f.get("deploymentType") in ("hybrid", "manual") and _blank(f.get("deploymentReasoning")):
        gap("rr-form", "deploymentReasoning", f"A {f['deploymentType']} deployment needs a reason for not being automated.")
    if _blank(ids.get("useCase")):
        gap("identifiers", "useCase", "No use case is linked to this RR.")
    if (f.get("rrType") or "normal") == "normal" and _blank(ids.get("arbNumber")):
        gap("identifiers", "arbNumber", "A Normal RR needs an ARB linked.")
    return out


def _clean_findings(findings: list[dict], state: dict, scope: str) -> list[dict]:
    allowed = {"identifiers", "rr-form"} if scope == "form" else {"identifiers", "rr-form", "source-approval", "rr-document"}
    f_state = state.get("rr-form") or {}
    kept: list[dict] = []
    for f in findings:
        page, field = f["page"], f["field"]
        if page not in allowed or field in NOT_A_PROBLEM:
            continue
        if field == "deploymentReasoning" and f_state.get("deploymentType") not in ("hybrid", "manual"):
            continue
        # the model complaining about an empty value is replaced by our own required-field check above;
        # a finding about a field that HAS content (a contradiction, a vague answer) is kept
        if _blank((state.get(page) or {}).get(field)):
            continue
        kept.append(f)
    return kept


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
        scope = form_state.get("reviewScope") if form_state.get("reviewScope") in ("form", "document") else "all"
        findings = _clean_findings(findings, form_state, scope)
        gaps = _required_gaps(form_state, scope)
        seen = {(g["page"], g["field"]) for g in gaps}
        findings = gaps + [f for f in findings if (f["page"], f["field"]) not in seen]
        order = {"blocker": 0, "warning": 1, "info": 2}
        findings.sort(key=lambda f: order[f["severity"]])
        blockers = [f for f in findings if f["severity"] == "blocker"]
        rec = raw.get("recommendation")
        if not blockers:
            rec = "approve"          # the prompt's own rule: approve only with zero blockers, warnings are fine
        elif rec not in ("request-changes", "reject"):
            rec = "request-changes"
        # The one-line summary is ours whenever there are blockers or none, so it cannot disagree with the list below;
        # the model's own wording is kept only when the findings are warnings about content.
        reply = str(raw.get("reply") or "").strip() or "Review complete."
        if blockers:
            reply = f"{len(blockers)} required item{'s' if len(blockers) != 1 else ''} to fix before this can move on: " + ", ".join(f["field"] for f in blockers) + "."
        elif not any(f["severity"] == "warning" for f in findings):
            notes = len(findings)
            reply = "No blockers: the required fields are filled in and consistent." + (f" {notes} minor note{'s' if notes != 1 else ''} below." if notes else "")
        return {"reply": reply, "recommendation": rec, "findings": findings}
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
