"""Integration tests for policy tracking, rechecking, and history lifecycle."""
import uuid
from unittest.mock import AsyncMock, patch
import pytest
from httpx import ASGITransport, AsyncClient
from app.main import app
from app.services.endpoint_discovery import SiteLegalDiscoveryResult
from app.services.extractor import ExtractionError
from app.routes import policies as policies_mod

MOCK_HTML_V1 = """
<!DOCTYPE html>
<html>
<head><title>Acme Privacy Policy</title></head>
<body>
<main>
<h1>Acme Privacy Policy</h1>
<p>Effective Date: January 1, 2026</p>
<p>We collect basic email addresses when you register for an account.</p>
<p>We do not sell personal information to third parties.</p>
</main>
</body>
</html>
"""

MOCK_HTML_V2 = """
<!DOCTYPE html>
<html>
<head><title>Acme Privacy Policy</title></head>
<body>
<main>
<h1>Acme Privacy Policy</h1>
<p>Effective Date: October 20, 2026</p>
<p>We collect basic email addresses and precise geolocation data continuously.</p>
<p>We may share aggregated behavioral analytics with trusted promotional partners.</p>
</main>
</body>
</html>
"""


@pytest.mark.asyncio
async def test_policy_full_lifecycle():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 1. Analyze initial policy URL
        with patch("app.routes.policies.safe_fetch_page", return_value=(MOCK_HTML_V1, "https://acme.test/privacy", 200)):
            resp1 = await client.post("/api/policies/analyze", json={"url": "https://acme.test/privacy"})
            assert resp1.status_code == 200
            data1 = resp1.json()
            policy_id = data1["id"]
            assert data1["canonical_url"] == "https://acme.test/privacy"
            assert data1["latest_snapshot_id"] is not None
            snap1_id = data1["latest_snapshot_id"]
            assert data1["latest_analysis"] is not None

        # 2. Check for updates when unchanged
        with patch("app.routes.policies.safe_fetch_page", return_value=(MOCK_HTML_V1, "https://acme.test/privacy", 200)):
            resp2 = await client.post(f"/api/policies/{policy_id}/check")
            assert resp2.status_code == 200
            data2 = resp2.json()
            assert data2["status"] == "unchanged"
            assert data2["old_snapshot_id"] == snap1_id
            assert data2["new_snapshot_id"] == snap1_id

        # 3. Check for updates when extraction fails (e.g. 500 error / timeout)
        # Should record failure and preserve old baseline!
        with patch("app.routes.policies.safe_fetch_page", side_effect=ExtractionError("Target server returned HTTP status 503")):
            resp3 = await client.post(f"/api/policies/{policy_id}/check")
            assert resp3.status_code == 200
            data3 = resp3.json()
            assert data3["status"] == "extraction_failed"
            assert "HTTP status 503" in data3["message"]
            assert data3["old_snapshot_id"] == snap1_id

        # Verify policy still has original snapshot as latest!
        pol_check = await client.get(f"/api/policies/{policy_id}")
        assert pol_check.status_code == 200
        assert pol_check.json()["latest_snapshot_id"] == snap1_id

        # 4. Check for updates when text changed
        with patch("app.routes.policies.safe_fetch_page", return_value=(MOCK_HTML_V2, "https://acme.test/privacy", 200)):
            resp4 = await client.post(f"/api/policies/{policy_id}/check")
            assert resp4.status_code == 200
            data4 = resp4.json()
            assert data4["status"] == "changed"
            assert data4["new_snapshot_id"] != snap1_id
            assert data4["diff_summary"]["total_changes"] >= 1

        # 5. Verify history lists all events
        resp_hist = await client.get(f"/api/policies/{policy_id}/history")
        assert resp_hist.status_code == 200
        events = resp_hist.json()
        assert len(events) >= 3  # initial, unchanged, extraction_failed, changed
        statuses = [e["status"] for e in events]
        assert "unchanged" in statuses
        assert "extraction_failed" in statuses
        assert "changed" in statuses


@pytest.mark.asyncio
async def test_character_for_character_match_bypasses_analysis():
    """Verify that submitting the same policy URL with identical extracted text reuses the baseline instantly without re-invoking AI analysis."""
    from app.routes import policies as policies_mod
    import uuid
    test_slug = uuid.uuid4().hex[:8]
    test_url = f"https://exactmatch-{test_slug}.test/terms"

    unique_html = f"""
    <!DOCTYPE html>
    <html>
    <head><title>Beta Terms of Service {test_slug}</title></head>
    <body>
    <main>
    <h1>Beta Terms of Service Agreement {test_slug}</h1>
    <p>Effective Date: November 15, 2026</p>
    <p>We process your profile data to provide seamless account authentication.</p>
    <p>All dispute arbitrations will be governed under California jurisdiction.</p>
    <p>Subscription payments renew automatically on the first day of each calendar month.</p>
    </main>
    </body>
    </html>
    """
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        with patch("app.routes.policies.safe_fetch_page", return_value=(unique_html, test_url, 200)), \
             patch("app.routes.policies.analyze_policy_risk", wraps=policies_mod.analyze_policy_risk) as mock_analyze:

            # 1. First submission: creates baseline
            resp1 = await client.post("/api/policies/analyze", json={"url": test_url})
            assert resp1.status_code == 200
            data1 = resp1.json()
            initial_snap_id = data1["latest_snapshot_id"]
            initial_score = data1["latest_analysis"]["risk_score"]
            initial_level = data1["latest_analysis"]["risk_level"]
            assert mock_analyze.call_count == 1

            # 2. Second submission with the exact same text / URL:
            # Must detect character-for-character match, bypass analyze_policy_risk (call_count remains 1),
            # return identical score, identical tier, and identical snapshot id.
            resp2 = await client.post("/api/policies/analyze", json={"url": f"{test_url}/"})
            assert resp2.status_code == 200
            data2 = resp2.json()

            assert data2["id"] == data1["id"]
            assert data2["latest_snapshot_id"] == initial_snap_id
            assert data2["latest_analysis"]["risk_score"] == initial_score
            assert data2["latest_analysis"]["risk_level"] == initial_level
            # Crucial requirement: AI analysis was NOT called a second time
            assert mock_analyze.call_count == 1

            # Verify history records unchanged event
            resp_hist = await client.get(f"/api/policies/{data1['id']}/history")
            assert resp_hist.status_code == 200
            events = resp_hist.json()
            assert any(e["status"] == "unchanged" for e in events)


@pytest.mark.asyncio
async def test_reanalyze_skipped_when_text_unchanged():
    """Verify that POST /api/policies/{id}/reanalyze skips AI execution and preserves score when unchanged."""
    test_slug = uuid.uuid4().hex[:8]
    test_url = f"https://reanalyze-{test_slug}.test/terms"
    sample_html = f"""<!DOCTYPE html>
    <html>
    <head><title>Reanalyze Test {test_slug}</title></head>
    <body>
    <main>
    <h1>Reanalyze Agreement {test_slug}</h1>
    <p>Effective Date: December 1, 2026. Please read this agreement carefully.</p>
    <p>All claims, controversies, and legal disputes between you and the company must be submitted to binding individual arbitration within 1 year.</p>
    <p>Subscriptions automatically renew at standard rates unless cancelled prior to the billing cycle.</p>
    </main>
    </body>
    </html>
    """
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        with patch("app.routes.policies.safe_fetch_page", return_value=(sample_html, test_url, 200)), \
             patch("app.routes.policies.analyze_policy_risk", wraps=policies_mod.analyze_policy_risk) as mock_analyze:

            # 1. Initial analysis
            resp1 = await client.post("/api/policies/analyze", json={"url": test_url})
            assert resp1.status_code == 200
            data1 = resp1.json()
            policy_id = data1["id"]
            original_score = data1["latest_analysis"]["risk_score"]
            assert mock_analyze.call_count == 1

            # 2. Re-analyze without changes: MUST skip AI call, preserve score and return skipped_unchanged
            resp_re = await client.post(f"/api/policies/{policy_id}/reanalyze")
            assert resp_re.status_code == 200
            data_re = resp_re.json()
            assert data_re["reanalysis_status"] == "skipped_unchanged"
            assert data_re["latest_analysis"]["risk_score"] == original_score
            # mock_analyze call count must remain 1 (no new AI execution)
            assert mock_analyze.call_count == 1

            # 3. Attempting to bypass with ?force=true: MUST still be ignored and skipped
            resp_force = await client.post(f"/api/policies/{policy_id}/reanalyze?force=true")
            assert resp_force.status_code == 200
            data_force = resp_force.json()
            assert data_force["reanalysis_status"] == "skipped_unchanged"
            assert data_force["latest_analysis"]["risk_score"] == original_score
            # mock_analyze call count must strictly remain 1
            assert mock_analyze.call_count == 1


@pytest.mark.asyncio
async def test_security_protections_and_nosql_mitigation():
    """Verify security headers, NoSQL injection rejection, and SSRF blocking."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 1. Security Headers verification
        resp_root = await client.get("/")
        assert resp_root.status_code == 200
        assert resp_root.headers.get("X-Content-Type-Options") == "nosniff"
        assert resp_root.headers.get("X-Frame-Options") == "DENY"
        assert "max-age" in resp_root.headers.get("Strict-Transport-Security", "")
        assert "none" in resp_root.headers.get("Content-Security-Policy", "")

        # 2. NoSQL injection attempt on policy_id (illegal characters, operator injection)
        malicious_ids = [
            "pol_$ne_null",
            "pol_{$gt:''}",
            "pol_123'OR'1'='1",
            "pol_123;DROP TABLE",
        ]
        for bad_id in malicious_ids:
            resp_bad = await client.get(f"/api/policies/{bad_id}")
            # Strict regex pattern validation rejects with 422 before touching the DB
            assert resp_bad.status_code == 422

        # 3. SSRF attempt on analyze endpoint
        resp_ssrf = await client.post("/api/policies/analyze", json={"url": "http://169.254.169.254/latest/meta-data/"})
        assert resp_ssrf.status_code == 400
        assert "blocked" in resp_ssrf.json().get("detail", "").lower() or "forbidden" in resp_ssrf.json().get("detail", "").lower()


@pytest.mark.asyncio
async def test_delete_policy_lifecycle():
    """Verify that deleting a tracked policy cascades and cleans up all related records."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Create a self-policy record
        resp = await client.post("/api/policies/analyze-self", json={"policy_type": "terms"})
        assert resp.status_code == 200
        pol_id = resp.json()["id"]

        # Verify it exists
        resp_get = await client.get(f"/api/policies/{pol_id}")
        assert resp_get.status_code == 200

        # Delete it
        resp_del = await client.delete(f"/api/policies/{pol_id}")
        assert resp_del.status_code == 200
        assert resp_del.json()["status"] == "deleted"

        # Verify 404 after deletion
        resp_after = await client.get(f"/api/policies/{pol_id}")
        assert resp_after.status_code == 404


@pytest.mark.asyncio
async def test_list_policies_with_details_zero_n_plus_one():
    """Verify list_policies_with_details returns pre-joined details without N+1 repository loops."""
    from app.db.repositories import repo
    from unittest.mock import patch

    # 1. Clear and populate repository with multiple policies
    await repo.clear_all_data()

    p1 = await repo.create_policy("https://example.com/terms", "https://example.com/terms", "Terms A", provenance="live")
    s1 = await repo.create_snapshot(p1["id"], "hash1", "Snapshot text 1", "test", "success", 200, "Terms A", provenance="live")
    a1 = await repo.create_analysis(
        p1["id"], "initial", s1["id"], "Summary 1", [], [], "model1", "passed", risk_score=25, risk_level="low", provenance="live"
    )

    p2 = await repo.create_policy("https://example.org/privacy", "https://example.org/privacy", "Privacy B", provenance="user_pasted")
    s2 = await repo.create_snapshot(p2["id"], "hash2", "Snapshot text 2", "user_pasted", "success", 200, "Privacy B", provenance="user_pasted")
    a2 = await repo.create_analysis(
        p2["id"], "initial", s2["id"], "Summary 2", [], [], "model1", "passed", risk_score=75, risk_level="high", provenance="user_pasted"
    )

    # 2. Call list_policies_with_details directly
    results = await repo.list_policies_with_details(limit=10)
    assert len(results) == 2
    r_map = {r["id"]: r for r in results}

    assert r_map[p1["id"]]["latest_analysis"]["risk_score"] == 25
    assert r_map[p1["id"]]["provenance"] == "live"

    assert r_map[p2["id"]]["latest_analysis"]["risk_score"] == 75
    assert r_map[p2["id"]]["provenance"] == "user_pasted"

    # 3. Test through HTTP GET /api/policies and ensure no N+1 calls to get_snapshot_by_id or get_latest_analysis_for_policy
    with patch.object(repo, "get_snapshot_by_id") as mock_get_snap, \
         patch.object(repo, "get_latest_analysis_for_policy") as mock_get_analysis:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.get("/api/policies")
            assert resp.status_code == 200
            data = resp.json()
            assert len(data) == 2
            # Crucial verification: N+1 loop methods must NEVER be called!
            mock_get_snap.assert_not_called()
            mock_get_analysis.assert_not_called()


@pytest.mark.asyncio
async def test_list_policies_with_details_mongo_aggregation_pipeline():
    """Verify that when MongoDB is active, list_policies_with_details executes the single aggregation pipeline."""
    from app.db.repositories import repo
    from unittest.mock import patch, MagicMock

    class AsyncMockCursor:
        def __init__(self, docs):
            self.docs = docs
            self.idx = 0

        def __aiter__(self):
            return self

        async def __anext__(self):
            if self.idx < len(self.docs):
                item = self.docs[self.idx]
                self.idx += 1
                return item
            raise StopAsyncIteration

    mock_raw_mongo_doc = {
        "_id": "pol_100",
        "id": "pol_100",
        "url": "https://company.test/terms",
        "canonical_url": "https://company.test/terms",
        "title": "Company Terms",
        "status": "active",
        "created_at": "2026-01-01T00:00:00Z",
        "last_checked_at": "2026-01-02T00:00:00Z",
        "latest_snapshot_id": "snp_100",
        "latest_analysis_docs": [
            {
                "_id": "ana_100",
                "id": "ana_100",
                "policy_id": "pol_100",
                "analysis_type": "initial",
                "new_snapshot_id": "snp_100",
                "summary": "Mongo summary",
                "risk_score": 42,
                "risk_level": "moderate",
                "findings": [],
                "changes": [],
                "model_id": "gemma",
                "created_at": "2026-01-02T00:00:00Z",
                "validation_status": "passed",
                "provenance": "live",
                "warnings": [],
            }
        ],
        "latest_snapshot_docs": [
            {
                "_id": "snp_100",
                "provenance": "live",
            }
        ],
    }

    mock_db = MagicMock()
    mock_collection = MagicMock()
    mock_cursor = AsyncMockCursor([dict(mock_raw_mongo_doc)])
    mock_collection.aggregate.return_value = mock_cursor
    mock_db.__getitem__.return_value = mock_collection

    with patch.object(repo, "_use_mongo", return_value=True), \
         patch("app.db.repositories.get_db", return_value=mock_db):
        results = await repo.list_policies_with_details(limit=25)
        assert len(results) == 1
        item = results[0]
        assert item["id"] == "pol_100"
        assert item["latest_analysis"]["risk_score"] == 42
        assert item["provenance"] == "live"

        # Verify aggregate was called with $lookup pipeline
        mock_collection.aggregate.assert_called_once()
        pipeline_arg = mock_collection.aggregate.call_args[0][0]
        stages = [list(stage.keys())[0] for stage in pipeline_arg]
        assert "$sort" in stages
        assert "$limit" in stages
        assert "$lookup" in stages


@pytest.mark.asyncio
async def test_legacy_snapshot_with_zwj_reports_unchanged_on_check():
    """Legacy DB snapshots containing U+200D ZWJ characters should not trigger false diffs on check or re-ingest."""
    import uuid
    from app.routes import policies as policies_mod
    from app.db.repositories import repo
    from app.main import app

    slug = uuid.uuid4().hex[:8]
    url = f"https://discord-test-{slug}.example/terms"
    legacy_text = (
        "\u200dIMPORTANT NOTE: Disputes are governed by arbitration.\u200d\n"
        "\u200dArbitration Rules. Standard rules apply.\n"
        "\u200dOpt-out. Email within 30 days."
    )
    clean_html = (
        "<html><head><title>Discord Terms</title></head><body><main>"
        "<p>IMPORTANT NOTE: Disputes are governed by arbitration.</p>"
        "<p>Arbitration Rules. Standard rules apply.</p>"
        "<p>Opt-out. Email within 30 days.</p>"
        "</main></body></html>"
    )

    pol = await repo.create_policy(url=url, canonical_url=url, title="Discord Terms")
    # Simulate a snapshot saved prior to ZWJ stripping (legacy hash + raw text with U+200D)
    snap = await repo.create_snapshot(
        policy_id=pol["id"],
        content_hash="legacy_hash_with_zwj_" + slug,
        extracted_text=legacy_text,
        extractor="http",
        extraction_status="success",
        source_status_code=200,
        title="Discord Terms",
        provenance="live",
        warnings=[],
    )
    await repo.create_analysis(
        policy_id=pol["id"],
        analysis_type="initial",
        new_snapshot_id=snap["id"],
        summary="Baseline summary",
        risk_score=40,
        risk_level="moderate",
        findings=[],
        changes=[],
        model_id="gemma",
        validation_status="passed",
        provenance="live",
        warnings=[],
    )
    await repo.update_policy(pol["id"], {"latest_snapshot_id": snap["id"]})

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        with patch("app.routes.policies.safe_fetch_page", return_value=(clean_html, url, 200)), \
             patch.object(policies_mod, "explain_policy_changes", side_effect=AssertionError("Should not run AI diff")) :
            check_resp = await client.post(f"/api/policies/{pol['id']}/check")
            assert check_resp.status_code == 200
            assert check_resp.json()["status"] == "unchanged"

            reingest_resp = await client.post("/api/policies/analyze", json={"url": url})
            assert reingest_resp.status_code == 200
            assert reingest_resp.json()["reanalysis_status"] == "skipped_unchanged"


@pytest.mark.asyncio
async def test_permanent_snapshots_and_multiple_diff_change_reports_e2e():
    """Verify historical snapshots persist permanently and multiple changes produce Diff Change Report #1, #2."""
    slug = uuid.uuid4().hex[:8]
    url = f"https://spotify-e2e-{slug}.example/terms"

    v1_html = """<!DOCTYPE html>
    <html><head><title>StreamCo Terms</title></head><body><main>
    <h1>StreamCo Terms of Service</h1>
    <p>Effective Date: January 1, 2026.</p>
    <p>Monthly subscription fee is $10 per month.</p>
    <p>You may cancel anytime through your account settings.</p>
    <p>Disputes are resolved in local small claims court.</p>
    </main></body></html>"""

    v2_html = """<!DOCTYPE html>
    <html><head><title>StreamCo Terms</title></head><body><main>
    <h1>StreamCo Terms of Service</h1>
    <p>Effective Date: June 1, 2026.</p>
    <p>Monthly subscription fee is $12 per month.</p>
    <p>You may cancel anytime through your account settings.</p>
    <p>Disputes must be resolved through binding individual arbitration.</p>
    </main></body></html>"""

    v3_html = """<!DOCTYPE html>
    <html><head><title>StreamCo Terms</title></head><body><main>
    <h1>StreamCo Terms of Service</h1>
    <p>Effective Date: December 1, 2026.</p>
    <p>Monthly subscription fee is $12 per month.</p>
    <p>You may cancel anytime through your account settings with 14 days notice.</p>
    <p>Disputes must be resolved through binding individual arbitration.</p>
    </main></body></html>"""

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 1. Initial baseline (v1)
        with patch("app.routes.policies.safe_fetch_page", return_value=(v1_html, url, 200)):
            r1 = await client.post("/api/policies/analyze", json={"url": url})
            assert r1.status_code == 200
            pol_id = r1.json()["id"]
            snp1_id = r1.json()["latest_snapshot_id"]
            assert r1.json()["diff_reports"] == []

        # 2. Unchanged recheck keeps using snp1_id and does NOT create duplicate snapshots
        with patch("app.routes.policies.safe_fetch_page", return_value=(v1_html, url, 200)):
            r_unchanged = await client.post(f"/api/policies/{pol_id}/check")
            assert r_unchanged.status_code == 200
            assert r_unchanged.json()["status"] == "unchanged"
            assert r_unchanged.json()["new_snapshot_id"] == snp1_id

            snaps_after_unchanged = await client.get(f"/api/policies/{pol_id}/snapshots")
            assert snaps_after_unchanged.status_code == 200
            assert len(snaps_after_unchanged.json()) == 1

        # 3. First change detected (v1 -> v2) -> creates snp2_id and Diff Change Report #1
        with patch("app.routes.policies.safe_fetch_page", return_value=(v2_html, url, 200)):
            r_chg1 = await client.post(f"/api/policies/{pol_id}/check")
            assert r_chg1.status_code == 200
            assert r_chg1.json()["status"] == "changed"
            assert r_chg1.json()["old_snapshot_id"] == snp1_id
            snp2_id = r_chg1.json()["new_snapshot_id"]
            assert snp2_id != snp1_id

        # Unchanged recheck on v2 keeps snp2_id and Report #1 count = 1
        with patch("app.routes.policies.safe_fetch_page", return_value=(v2_html, url, 200)):
            r_unchanged2 = await client.post(f"/api/policies/{pol_id}/check")
            assert r_unchanged2.status_code == 200
            assert r_unchanged2.json()["status"] == "unchanged"
            assert r_unchanged2.json()["new_snapshot_id"] == snp2_id

        # 4. Second change detected (v2 -> v3) -> creates snp3_id and Diff Change Report #2
        with patch("app.routes.policies.safe_fetch_page", return_value=(v3_html, url, 200)):
            r_chg2 = await client.post(f"/api/policies/{pol_id}/check")
            assert r_chg2.status_code == 200
            assert r_chg2.json()["status"] == "changed"
            assert r_chg2.json()["old_snapshot_id"] == snp2_id
            snp3_id = r_chg2.json()["new_snapshot_id"]
            assert snp3_id not in (snp1_id, snp2_id)

        # 5. Verify all 3 historical snapshots are permanently stored and retrievable verbatim
        snaps_resp = await client.get(f"/api/policies/{pol_id}/snapshots")
        assert snaps_resp.status_code == 200
        snaps_list = snaps_resp.json()
        assert len(snaps_list) == 3
        assert [s["version"] for s in snaps_list] == [3, 2, 1]
        assert snaps_list[0]["id"] == snp3_id and snaps_list[0]["is_latest"] is True
        assert snaps_list[1]["id"] == snp2_id and snaps_list[1]["is_latest"] is False
        assert snaps_list[2]["id"] == snp1_id and snaps_list[2]["is_latest"] is False

        s1_text = (await client.get(f"/api/policies/{pol_id}/snapshots/{snp1_id}")).json()["extracted_text"]
        s2_text = (await client.get(f"/api/policies/{pol_id}/snapshots/{snp2_id}")).json()["extracted_text"]
        s3_text = (await client.get(f"/api/policies/{pol_id}/snapshots/{snp3_id}")).json()["extracted_text"]
        assert "$10 per month" in s1_text
        assert "$12 per month" in s2_text and "small claims" not in s2_text
        assert "14 days notice" in s3_text

        # 6. Verify Diff Change Report #1 and #2 both persist on GET /policies/{id} and GET /policies/{id}/diffs
        pol_resp = await client.get(f"/api/policies/{pol_id}")
        assert pol_resp.status_code == 200
        pol_data = pol_resp.json()
        assert len(pol_data["diff_reports"]) == 2
        rep1, rep2 = pol_data["diff_reports"]
        assert rep1["report_number"] == 1
        assert rep1["old_snapshot_id"] == snp1_id
        assert rep1["new_snapshot_id"] == snp2_id
        assert rep1["total_changes"] >= 2

        assert rep2["report_number"] == 2
        assert rep2["old_snapshot_id"] == snp2_id
        assert rep2["new_snapshot_id"] == snp3_id
        assert rep2["total_changes"] >= 1

        diffs_resp = await client.get(f"/api/policies/{pol_id}/diffs")
        assert diffs_resp.status_code == 200
        assert len(diffs_resp.json()) == 2

        # 7. Re-analyze on v3 must preserve all historical snapshots and both diff change reports
        with patch("app.routes.policies.safe_fetch_page", return_value=(v3_html, url, 200)):
            re_resp = await client.post(f"/api/policies/{pol_id}/reanalyze")
            assert re_resp.status_code == 200
            re_data = re_resp.json()
            assert re_data["latest_snapshot_id"] == snp3_id
            assert len(re_data["diff_reports"]) == 2
            assert [r["report_number"] for r in re_data["diff_reports"]] == [1, 2]
            assert len((await client.get(f"/api/policies/{pol_id}/snapshots")).json()) == 3


@pytest.mark.asyncio
async def test_legacy_db_structure_and_missing_old_snapshot_handled_gracefully():
    """Verify legacy DB records with missing old snapshots, naive datetimes, and quirky change fields load cleanly."""
    from datetime import datetime
    from app.db.repositories import repo

    slug = uuid.uuid4().hex[:8]
    pol_id = f"pol_legacy_{slug}"
    snap_new_id = f"snp_new_{slug}"
    snap_missing_old_id = f"snp_missing_{slug}"

    # Insert legacy records directly into repo in-memory store simulating older DB schema
    repo._mem_policies[pol_id] = {
        "_id": pol_id,
        "id": pol_id,
        "url": f"https://legacy-{slug}.example/terms",
        "canonical_url": f"https://legacy-{slug}.example/terms",
        "title": "Legacy Policy",
        "status": "active",
        "created_at": datetime(2026, 1, 1, 12, 0, 0),  # naive datetime
        "last_checked_at": datetime(2026, 2, 1, 12, 0, 0),
        "latest_snapshot_id": snap_new_id,
    }
    repo._mem_snapshots[snap_new_id] = {
        "_id": snap_new_id,
        "id": snap_new_id,
        "policy_id": pol_id,
        "checked_at": datetime(2026, 2, 1, 12, 0, 0),  # naive datetime, no immutable field
        "content_hash": f"hash_{slug}",
        "extracted_text": "Section 1: Updated policy text.",
        "extractor": "http",
        "extraction_status": "success",
        "source_status_code": 200,
        "title": "Legacy Policy",
    }
    # Change analysis pointing to a missing old snapshot + legacy empty significance/source_version/summary=None
    ana_id = f"ana_legacy_{slug}"
    repo._mem_analyses[ana_id] = {
        "_id": ana_id,
        "id": ana_id,
        "policy_id": pol_id,
        "analysis_type": "change",
        "old_snapshot_id": snap_missing_old_id,
        "new_snapshot_id": snap_new_id,
        "summary": None,
        "findings": [],
        "changes": [
            {
                "change_id": "diff_1",
                "change_type": "modification",
                "old_text": "Section 1: Old policy text.",
                "new_text": "Section 1: Updated policy text.",
                "significance": "",
                "source_version": "",
            }
        ],
        "model_id": None,
        "created_at": datetime(2026, 2, 1, 12, 0, 0),
        "validation_status": "unexpected_legacy_status",
    }

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        pol_resp = await client.get(f"/api/policies/{pol_id}")
        assert pol_resp.status_code == 200
        pol_data = pol_resp.json()
        assert len(pol_data["diff_reports"]) == 1
        rep = pol_data["diff_reports"][0]
        assert rep["report_number"] == 1
        assert rep["old_snapshot_id"] == snap_missing_old_id
        assert rep["changes"][0]["significance"] == "uncertain"
        assert rep["changes"][0]["source_version"] is None

        snaps_resp = await client.get(f"/api/policies/{pol_id}/snapshots")
        assert snaps_resp.status_code == 200
        snaps = snaps_resp.json()
        assert len(snaps) == 1
        assert snaps[0]["id"] == snap_new_id
        assert snaps[0]["version"] == 1

        missing_resp = await client.get(f"/api/policies/{pol_id}/snapshots/{snap_missing_old_id}")
        assert missing_resp.status_code == 404


@pytest.mark.asyncio
async def test_whitespace_only_and_oscillating_duplicate_snapshots_ignored_and_deduplicated():
    """Whitespace-only diffs and oscillating duplicate snapshots (v1->v2->v1->v2) must not produce fake v3/v4 or duplicate reports."""
    from datetime import datetime, timezone, timedelta
    from app.db.repositories import repo
    from app.services.normalizer import compute_content_hash

    slug = uuid.uuid4().hex[:8]
    pol_id = f"pol_dedup_{slug}"
    t1 = "Section 1: Standard terms.\n\nSection 2: Fee is $10 monthly.\n\nSection 3: Privacy notice stays the same."
    t2 = "Section 1: Standard terms.\n\nSection 2: Fee is $15 monthly.\n\nSection 3: Privacy notice stays the same.\n\nSection 4: Arbitration applies."
    t2_ws = "Section 1: Standard terms.   \u200d\n\nSection 2:  Fee is $15 monthly.\n\nSection 3: Privacy notice stays the same.\nSection 4:  Arbitration applies. "

    base_ts = datetime(2026, 10, 1, 12, 0, 0, tzinfo=timezone.utc)
    s1, s2, s3, s4 = f"snp_d1_{slug}", f"snp_d2_{slug}", f"snp_d3_{slug}", f"snp_d4_{slug}"

    repo._mem_policies[pol_id] = {
        "_id": pol_id,
        "id": pol_id,
        "url": f"https://dedup-{slug}.example/terms",
        "canonical_url": f"https://dedup-{slug}.example/terms",
        "title": "Dedup Test Policy",
        "status": "active",
        "created_at": base_ts,
        "last_checked_at": base_ts + timedelta(days=3),
        "latest_snapshot_id": s4,
    }
    for sid, txt, offset_days in [
        (s1, t1, 0),
        (s2, t2, 1),
        (s3, t1, 2),      # exact duplicate of v1
        (s4, t2_ws, 3),   # whitespace/ZWJ duplicate of v2
    ]:
        repo._mem_snapshots[sid] = {
            "_id": sid,
            "id": sid,
            "policy_id": pol_id,
            "checked_at": base_ts + timedelta(days=offset_days),
            "content_hash": compute_content_hash(txt),
            "extracted_text": txt,
            "extractor": "http",
            "extraction_status": "success",
            "source_status_code": 200,
            "title": "Dedup Test Policy",
        }

    # Coarse legacy Report #1 + oscillating Report #2 + duplicate/ws Report #3
    for idx, (old_id, new_id, offset_days) in enumerate([
        (s1, s2, 1),
        (s2, s3, 2),
        (s3, s4, 3),
    ], start=1):
        aid = f"ana_d{idx}_{slug}"
        repo._mem_analyses[aid] = {
            "_id": aid,
            "id": aid,
            "policy_id": pol_id,
            "analysis_type": "change",
            "old_snapshot_id": old_id,
            "new_snapshot_id": new_id,
            "summary": f"Change #{idx}",
            "findings": [],
            "changes": [{"change_id": "diff_1", "change_type": "modification", "old_text": "old", "new_text": "new"}],
            "model_id": "gemma",
            "created_at": base_ts + timedelta(days=offset_days),
            "validation_status": "passed",
        }

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        snaps = (await client.get(f"/api/policies/{pol_id}/snapshots")).json()
        assert len(snaps) == 2
        assert [(s["version"], s["id"], s["is_latest"]) for s in snaps] == [(2, s2, True), (1, s1, False)]

        diffs = (await client.get(f"/api/policies/{pol_id}/diffs")).json()
        assert len(diffs) == 1
        assert diffs[0]["report_number"] == 1
        assert diffs[0]["old_snapshot_id"] == s1
        assert diffs[0]["new_snapshot_id"] == s2
        assert diffs[0]["total_changes"] == 2  # expanded from coarse legacy block

        # Checking with whitespace-only variation or matching v1 must report unchanged without adding v3
        ws_html = "<html><body><main><p>Section 1:   Standard terms.</p><p>Section 2: Fee is $15 monthly.</p><p>Section 3: Privacy notice stays the same.</p><p>Section 4: Arbitration applies.</p></main></body></html>"
        with patch("app.routes.policies.safe_fetch_page", return_value=(ws_html, f"https://dedup-{slug}.example/terms", 200)):
            chk = await client.post(f"/api/policies/{pol_id}/check")
            assert chk.status_code == 200
            assert chk.json()["status"] == "unchanged"
            assert len((await client.get(f"/api/policies/{pol_id}/snapshots")).json()) == 2


@pytest.mark.asyncio
async def test_rejects_non_legal_urls_for_both_url_and_paste():
    """Verify non-legal URLs are rejected outright for both URL Link and User Pasted modes."""
    valid_body = (
        "Acme Terms of Service. All disputes shall be resolved through binding individual arbitration. "
        "You may cancel your subscription at any time in your account settings."
    )
    non_legal_urls = [
        "https://example.com",
        "https://example.com/",
        "https://example.com/pricing",
        "https://example.com/blog/company-update",
        "https://github.com/torvalds/linux",
        "https://en.wikipedia.org/wiki/Cat",
        "https://reddit.com/r/privacy",
    ]
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        for bad_url in non_legal_urls:
            # 1. Via URL mode
            resp_url = await client.post("/api/policies/analyze", json={"url": bad_url})
            assert resp_url.status_code == 400, f"Expected 400 for URL mode {bad_url}, got {resp_url.status_code}"
            assert "valid legal document url" in resp_url.json()["detail"].lower()

            # 2. User Pasted mode
            resp_paste = await client.post(
                "/api/policies/analyze",
                json={"url": bad_url, "raw_text": valid_body},
            )
            assert resp_paste.status_code == 400, f"Expected 400 for Paste mode {bad_url}, got {resp_paste.status_code}"
            assert "valid legal document url" in resp_paste.json()["detail"].lower()


@pytest.mark.asyncio
async def test_directory_and_sourcetree_nesting_resolves_legal_findings():
    """Verify /legal directory and GitHub /tree/ sourcetree URLs nest into available paths to extract findings."""
    slug = uuid.uuid4().hex[:8]
    dir_url = f"https://hub-{slug}.example/legal"
    nested_terms_url = f"https://hub-{slug}.example/legal/terms-of-service"

    dir_html = """<!DOCTYPE html>
    <html><head><title>Legal Center</title></head><body>
    <nav>
      <h1>Legal Center</h1>
      <ul>
        <li><a href="/legal/privacy-policy">Privacy Policy</a></li>
        <li><a href="/legal/terms-of-service">Terms of Service</a></li>
      </ul>
    </nav>
    </body></html>"""

    nested_terms_html = """<!DOCTYPE html>
    <html><head><title>HubCo Terms of Service</title></head><body><main>
    <h1>HubCo Terms of Service</h1>
    <p>Effective Date: November 1, 2026.</p>
    <p>All disputes arising under this agreement shall be settled by mandatory binding individual arbitration.</p>
    <p>Subscriptions automatically renew every month unless cancelled 48 hours prior to renewal.</p>
    </main></body></html>"""

    async def mock_fetch(u):
        if u.rstrip("/") == dir_url:
            return dir_html, dir_url, 200
        if u.rstrip("/") == nested_terms_url:
            return nested_terms_html, nested_terms_url, 200
        raise ExtractionError("Target server returned HTTP status 404")

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        with patch("app.routes.policies.discover_site_legal_endpoints", new=AsyncMock(return_value=SiteLegalDiscoveryResult())), \
             patch("app.routes.policies.safe_fetch_page", side_effect=mock_fetch):
            resp = await client.post("/api/policies/analyze", json={"url": dir_url})
            assert resp.status_code == 200, resp.text
            data = resp.json()
            assert data["canonical_url"] == nested_terms_url
            assert "HubCo Terms of Service" in data["title"]
            assert any("Resolved legal directory" in w for w in data["warnings"])
            assert data["latest_analysis"] is not None

    # Also test GitHub sourcetree /tree/main/legal -> /blob/main/legal/TERMS.md
    tree_url = f"https://github.com/acme-{slug}/platform/tree/main/legal"
    blob_url = f"https://github.com/acme-{slug}/platform/blob/main/legal/TERMS.md"
    tree_html = f"""<!DOCTYPE html>
    <html><head><title>legal directory</title></head><body>
      <a href="/acme-{slug}/platform/blob/main/legal/README.md">README.md</a>
      <a href="/acme-{slug}/platform/blob/main/legal/TERMS.md">TERMS.md</a>
    </body></html>"""
    blob_html = """<!DOCTYPE html>
    <html><head><title>TERMS.md</title></head><body><main>
    <h1>Platform Terms of Service</h1>
    <p>Effective Date: December 1, 2026.</p>
    <p>By using this software you agree to binding individual arbitration and waiver of class action lawsuits.</p>
    <p>We disclaim all warranties and limit liability to the maximum extent permitted by law.</p>
    </main></body></html>"""

    async def mock_gh_fetch(u):
        if u.rstrip("/") == tree_url:
            return tree_html, tree_url, 200
        if u.rstrip("/") == blob_url:
            return blob_html, blob_url, 200
        raise ExtractionError("Target server returned HTTP status 404")

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        with patch("app.routes.policies.discover_site_legal_endpoints", new=AsyncMock(return_value=SiteLegalDiscoveryResult())), \
             patch("app.routes.policies.safe_fetch_page", side_effect=mock_gh_fetch):
            resp_gh = await client.post("/api/policies/analyze", json={"url": tree_url})
            assert resp_gh.status_code == 200, resp_gh.text
            data_gh = resp_gh.json()
            assert data_gh["canonical_url"] == blob_url
            assert data_gh["latest_analysis"] is not None


@pytest.mark.asyncio
async def test_directory_404_falls_back_to_canonical_nested_legal_subpath():
    """Verify that when /legal returns 404, canonical nested paths (/legal/terms) are checked."""
    slug = uuid.uuid4().hex[:8]
    dir_url = f"https://canon-{slug}.example/legal"
    nested_url = f"https://canon-{slug}.example/legal/terms"

    terms_html = """<!DOCTYPE html>
    <html><head><title>Canon Terms of Service</title></head><body><main>
    <h1>Canon Terms of Service</h1>
    <p>Effective Date: October 1, 2026.</p>
    <p>All disputes shall be resolved via binding arbitration under Delaware governing law.</p>
    <p>You may terminate your account at any time; fees paid are non-refundable.</p>
    </main></body></html>"""

    async def mock_fetch(u):
        if u.rstrip("/") == nested_url:
            return terms_html, nested_url, 200
        raise ExtractionError("Target server returned HTTP status 404")

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        with patch("app.routes.policies.discover_site_legal_endpoints", new=AsyncMock(return_value=SiteLegalDiscoveryResult())), \
             patch("app.routes.policies.safe_fetch_page", side_effect=mock_fetch):
            resp = await client.post("/api/policies/analyze", json={"url": dir_url})
            assert resp.status_code == 200, resp.text
            assert resp.json()["canonical_url"] == nested_url


@pytest.mark.asyncio
async def test_rejects_live_non_legal_document_at_legal_endpoint():
    """Verify that if a /terms URL serves non-legal content (e.g. bakery page / soft 404), it is rejected outright."""
    slug = uuid.uuid4().hex[:8]
    bad_page_url = f"https://notlegal-{slug}.example/terms"
    bakery_html = """<!DOCTYPE html>
    <html><head><title>Fresh Sourdough Bakery</title></head><body><main>
    <h1>Welcome to Fresh Sourdough Bakery</h1>
    <p>Preheat your oven to 450 degrees Fahrenheit and bake fresh sourdough loaves every morning.</p>
    <p>Visit our storefront daily from 7am to 5pm for croissants, bagels, and artisanal pastries.</p>
    </main></body></html>"""

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        with patch("app.routes.policies.discover_site_legal_endpoints", new=AsyncMock(return_value=SiteLegalDiscoveryResult())), \
             patch("app.routes.policies.safe_fetch_page", return_value=(bakery_html, bad_page_url, 200)):
            resp = await client.post("/api/policies/analyze", json={"url": bad_page_url})
            assert resp.status_code == 422
            assert "legal document" in resp.json()["detail"].lower()






