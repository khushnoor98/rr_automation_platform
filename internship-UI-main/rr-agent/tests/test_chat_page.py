from graph import _page_for_fields


def test_rr_form_fields_mislabelled_as_source_approval_are_corrected():
    assert _page_for_fields("source-approval", {"title": "x", "eta": "2026-12-01", "platform": "api"}) == "rr-form"


def test_a_correct_label_is_kept():
    assert _page_for_fields("source-approval", {"sourceTable": "a.b", "sourceJustification": "z"}) == "source-approval"
    assert _page_for_fields("rr-form", {}) == "rr-form"


def test_a_tie_keeps_the_claimed_page():
    # arbNumber is valid on both rr-form and identifiers, so it alone does not move the page
    assert _page_for_fields("identifiers", {"userStoryId": "US-1", "arbNumber": "ARB-1"}) == "identifiers"
