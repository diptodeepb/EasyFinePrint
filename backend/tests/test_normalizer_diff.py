"""Tests for text normalization, SHA-256 hashing, and deterministic diffing."""
from app.services.normalizer import normalize_policy_text, compute_content_hash
from app.services.diff_engine import compute_policy_diff, split_into_paragraphs


def test_normalization_whitespace_and_newlines():
    raw_text = "Section 1.   Terms of Use.  \r\n\r\n\r\n\r\nParagraph 1 text here.\tExtra   spaces."
    norm = normalize_policy_text(raw_text)
    assert "\r" not in norm
    assert "Section 1. Terms of Use." in norm
    assert "Extra spaces." in norm
    assert "\n\n\n" not in norm


def test_identical_hash_for_formatting_changes():
    t1 = "1. Acceptance of Terms\n\nYou agree to these terms."
    t2 = "1.   Acceptance of Terms\r\n\r\n\r\nYou agree   to these terms.  "
    h1 = compute_content_hash(t1)
    h2 = compute_content_hash(t2)
    assert h1 == h2


def test_diff_identical_text_unchanged():
    text = "Clause A: All rights reserved.\n\nClause B: No warranties provided."
    diff = compute_policy_diff(text, text)
    assert diff["has_changes"] is False
    assert diff["summary"]["total_changes"] == 0
    assert len(diff["changes"]) == 0


def test_diff_clause_added():
    old_text = "Clause A: Standard terms apply."
    new_text = "Clause A: Standard terms apply.\n\nClause B: Subscriptions auto-renew every 30 days unless canceled."
    diff = compute_policy_diff(old_text, new_text)
    assert diff["has_changes"] is True
    assert diff["summary"]["additions"] == 1
    assert diff["summary"]["removals"] == 0
    change = diff["changes"][0]
    assert change["change_type"] == "addition"
    assert "auto-renew" in change["new_text"]
    assert change["old_text"] is None


def test_diff_clause_removed():
    old_text = "Clause 1: Account setup.\n\nClause 2: Cancellation allowed anytime via dashboard.\n\nClause 3: Contact."
    new_text = "Clause 1: Account setup.\n\nClause 3: Contact."
    diff = compute_policy_diff(old_text, new_text)
    assert diff["has_changes"] is True
    assert diff["summary"]["removals"] == 1
    change = diff["changes"][0]
    assert change["change_type"] == "removal"
    assert "Cancellation allowed" in change["old_text"]


def test_diff_clause_modified():
    old_text = "Liability Cap: In no event shall our liability exceed $500 total."
    new_text = "Liability Cap: In no event shall our liability exceed $10 total or the amount paid in the last 30 days."
    diff = compute_policy_diff(old_text, new_text)
    assert diff["has_changes"] is True
    assert diff["summary"]["modifications"] == 1
    change = diff["changes"][0]
    assert change["change_type"] == "modification"
    assert "$500" in change["old_text"]
    assert "$10" in change["new_text"]


def test_invisible_zero_width_chars_do_not_trigger_diff():
    clean = (
        "IMPORTANT NOTE: Disputes are governed by arbitration.\n\n"
        "Arbitration Rules. Standard rules apply.\n\n"
        "Opt-out. Email within 30 days."
    )
    with_zwj = (
        "\u200dIMPORTANT NOTE: Disputes are governed by arbitration.\u200d\n\n"
        "\u200dArbitration\u200b Rules\u00ad. Standard rules apply.\n\n"
        "\ufeff\u2060Opt-out. Email within 30 days."
    )
    assert compute_content_hash(clean) == compute_content_hash(with_zwj)
    diff = compute_policy_diff(clean, with_zwj)
    assert diff["has_changes"] is False
    assert diff["summary"]["total_changes"] == 0


def test_diff_single_newline_document_produces_separate_diffs():
    """Single-newline extracted text (e.g. Trafilatura) should produce separate diffs per changed region."""
    old_text = "\n".join([
        "Section 1: Welcome to Acme.",
        "Section 2: Fee is $10 per month.",
        "Section 3: Standard terms remain unchanged.",
        "Section 4: Privacy rules remain unchanged.",
        "Section 5: Contact support@acme.test.",
    ])
    new_text = "\n".join([
        "Section 1: Welcome to Acme.",
        "Section 2: Fee is $15 per month.",
        "Section 3: Standard terms remain unchanged.",
        "Section 4: Privacy rules remain unchanged.",
        "Section 4.5: Added binding arbitration clause.",
        "Section 5: Contact support@acme.test.",
    ])
    diff = compute_policy_diff(old_text, new_text)
    assert diff["has_changes"] is True
    assert diff["summary"]["total_changes"] == 2
    assert len(diff["changes"]) == 2
    assert diff["changes"][0]["change_type"] == "modification"
    assert "$10" in diff["changes"][0]["old_text"]
    assert "$15" in diff["changes"][0]["new_text"]
    assert diff["changes"][1]["change_type"] == "addition"
    assert "arbitration" in diff["changes"][1]["new_text"]


def test_whitespace_only_changes_do_not_trigger_diff():
    """Pure whitespace, indentation, or line-wrap rearrangements must not trigger a diff."""
    t1 = "Clause 1: Standard terms apply.\n\nClause 2: Contact support@acme.test."
    t2 = "Clause 1:   Standard terms apply.   Clause 2:\tContact  support@acme.test."
    diff = compute_policy_diff(t1, t2)
    assert diff["has_changes"] is False
    assert diff["summary"]["total_changes"] == 0
