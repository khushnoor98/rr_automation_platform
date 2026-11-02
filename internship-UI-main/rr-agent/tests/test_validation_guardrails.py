"""The plain rules around the validation model: required gaps come from code, optional fields and
out-of-scope pages are never reported (see graph._required_gaps / _clean_findings)."""
import os

os.environ.setdefault("JWT_SECRET", "test-secret")
os.environ.setdefault("DATABRICKS_MODEL", "mock")

from graph import _clean_findings, _required_gaps  # noqa: E402

GOOD_FORM = {
    "identifiers": {"userStoryId": "US-1", "featureId": "", "useCase": "UC-1", "arbNumber": "ARB-1"},
    "rr-form": {
        "title": "t", "rrType": "normal", "areaPath": "a", "iteration": "s", "taskId": "",
        "deploymentType": "automated", "deploymentReasoning": "", "businessVertical": "retail",
        "platform": "backend", "eta": "2027-01-01", "etaChangeReason": "", "useCases": ["does a thing"],
        "estDevEffort": "24", "estReleaseEffort": "8",
    },
}


def f(page, field, severity="blocker", message="x"):
    return {"page": page, "field": field, "severity": severity, "message": message}


def test_complete_automated_form_has_no_gaps():
    assert _required_gaps(GOOD_FORM, "form") == []


def test_missing_required_fields_are_blockers():
    state = {"identifiers": {"useCase": "", "arbNumber": ""}, "rr-form": {"rrType": "normal", "deploymentType": "manual", "useCases": []}}
    fields = {g["field"] for g in _required_gaps(state, "form")}
    assert {"title", "platform", "eta", "useCases", "deploymentReasoning", "useCase", "arbNumber"} <= fields


def test_reasoning_only_for_hybrid_or_manual():
    assert not any(g["field"] == "deploymentReasoning" for g in _required_gaps(GOOD_FORM, "form"))


def test_minor_rr_does_not_need_an_arb():
    state = {"identifiers": {"useCase": "UC-1", "arbNumber": ""}, "rr-form": {**GOOD_FORM["rr-form"], "rrType": "minor"}}
    assert not any(g["field"] == "arbNumber" for g in _required_gaps(state, "form"))


def test_document_review_has_no_form_gaps():
    assert _required_gaps({"rr-form": {}}, "document") == []


def test_findings_outside_scope_or_about_optional_fields_are_dropped():
    raw = [
        f("rr-document", "tables"),                 # the document is not under review
        f("rr-form", "taskId"),                     # created later
        f("rr-form", "etaChangeReason", "warning"),
        f("rr-form", "estDevEffort", "info"),
        f("rr-form", "deploymentReasoning"),        # automated: correct to be empty
        f("identifiers", "featureId"),              # optional
    ]
    assert _clean_findings(raw, GOOD_FORM, "form") == []


def test_findings_about_content_are_kept():
    state = {"identifiers": GOOD_FORM["identifiers"], "rr-form": {**GOOD_FORM["rr-form"], "deploymentType": "manual", "eta": "2026-10-31"}}
    kept = _clean_findings([f("rr-form", "eta", "warning", "same-day ETA for a manual deployment")], state, "form")
    assert [k["field"] for k in kept] == ["eta"]
