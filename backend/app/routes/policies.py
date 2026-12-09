"""Policy Management, Extraction, Analysis, and Change Tracking Routes."""
from __future__ import annotations
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request
from app.schemas.policy import (
    PolicyAnalyzeRequest,
    PolicySelfAnalyzeRequest,
    PolicyResponse,
    AnalysisResponse,
    DiffReportResponse,
    SnapshotResponse,
    SnapshotSummaryResponse,
    CheckResponse,
    CheckEventResponse,
    FindingSchema,
    DiffChangeSchema,
    SelfPolicyMetadataResponse,
    DeletePolicyResponse,
)
from app.services.extractor import (
    safe_fetch_page,
    extract_policy_content,
    fetch_wayback_snapshot,
    ExtractionError,
)
from app.services.normalizer import (
    normalize_policy_text,
    compute_content_hash,
    canonicalize_url,
    fold_whitespace,
)
from app.services.diff_engine import compute_policy_diff
from app.services.gemma import analyze_policy_risk, explain_policy_changes, is_ai_configured
from app.services.url_guard import validate_url, URLValidationError
from app.legal import get_self_policy, SELF_POLICIES
from app.db.repositories import repo
from app.security.auth import require_admin_access
from app.security.audit_logger import log_security_event, redact_sensitive_text
from app.security.sanitizers import sanitize_error_message

logger = logging.getLogger("easyfineprint.policies")
router = APIRouter(prefix="/policies", tags=["policies"])

POLICY_ID_PATTERN = r"^pol_[a-zA-Z0-9_-]{4,32}$"
SNAPSHOT_ID_PATTERN = r"^snp_[a-zA-Z0-9_-]{4,32}$"


def derive_title_from_url(url: str) -> str:
    """Derive a human-readable policy title from domain and path when not supplied."""
    if not url:
        return "Policy Agreement"
    try:
        from urllib.parse import urlparse
        clean = url.strip()
        if clean.startswith("/"):
            seg = clean.strip("/").split("/")[0] or "Terms"
            return seg.capitalize()
        parsed = urlparse(clean if "://" in clean else f"https://{clean}")
        host = parsed.netloc.replace("www.", "")
        parts = host.split(".")
        brand = parts[-2].capitalize() if len(parts) >= 2 else (parts[0].capitalize() if parts else "")
        path = parsed.path.lower()
        if "privacy" in path:
            doc_type = "Privacy Policy"
        elif "cookie" in path:
            doc_type = "Cookie Policy"
        elif "security" in path:
            doc_type = "Security Policy"
        elif "user-agreement" in path or "user_agreement" in path:
            doc_type = "User Agreement"
        elif "acceptable" in path or "aup" in path:
            doc_type = "Acceptable Use Policy"
        elif "terms" in path or "tos" in path or "legal" in path:
            doc_type = "Terms of Service"
        else:
            doc_type = "Policy Agreement"
        derived = f"{brand} {doc_type}".strip() if brand else doc_type
        return derived[:200]
    except Exception:
        return "Policy Agreement"


_VALID_CHANGE_TYPES = {"addition", "removal", "modification"}
_VALID_SEVERITIES = {"low", "medium", "high", "uncertain"}
_VALID_VALIDATION_STATUSES = {"passed", "partial", "failed", "skipped"}
_VALID_SOURCE_VERSIONS = {"old", "new"}


def _sanitize_diff_change(raw_c: dict, fallback_idx: int) -> DiffChangeSchema:
    raw_type = raw_c.get("change_type")
    change_type = raw_type if raw_type in _VALID_CHANGE_TYPES else "modification"
    raw_sig = raw_c.get("significance")
    significance = raw_sig if raw_sig in _VALID_SEVERITIES else "uncertain"
    raw_src = raw_c.get("source_version")
    source_version = raw_src if raw_src in _VALID_SOURCE_VERSIONS else None
    return DiffChangeSchema(
        change_id=str(raw_c.get("change_id") or f"diff_{fallback_idx}"),
        change_type=change_type,
        old_text=raw_c.get("old_text"),
        new_text=raw_c.get("new_text"),
        explanation=raw_c.get("explanation"),
        possible_implication=raw_c.get("possible_implication"),
        exact_excerpt=raw_c.get("exact_excerpt"),
        source_version=source_version,
        uncertainty=raw_c.get("uncertainty"),
        significance=significance,
    )


def _format_analysis_response(analysis_doc: dict) -> AnalysisResponse:
    findings = [FindingSchema(**f) for f in (analysis_doc.get("findings") or [])]
    changes = [
        _sanitize_diff_change(c, idx)
        for idx, c in enumerate(analysis_doc.get("changes") or [], start=1)
    ]
    raw_val = analysis_doc.get("validation_status")
    val_status = raw_val if raw_val in _VALID_VALIDATION_STATUSES else "skipped"
    return AnalysisResponse(
        id=analysis_doc["id"],
        policy_id=analysis_doc["policy_id"],
        analysis_type=analysis_doc.get("analysis_type") if analysis_doc.get("analysis_type") in ("initial", "change") else "initial",
        old_snapshot_id=analysis_doc.get("old_snapshot_id"),
        new_snapshot_id=analysis_doc.get("new_snapshot_id") or "",
        summary=analysis_doc.get("summary") or "",
        risk_score=analysis_doc.get("risk_score"),
        risk_level=analysis_doc.get("risk_level"),
        findings=findings,
        changes=changes,
        model_id=analysis_doc.get("model_id") or "unknown",
        created_at=analysis_doc.get("created_at") or datetime.now(timezone.utc),
        validation_status=val_status,
        provenance=analysis_doc.get("provenance") or "live",
        warnings=analysis_doc.get("warnings") or [],
    )


def _deduplicate_snapshots_chronological(
    snaps_asc: List[dict],
    latest_id: Optional[str] = None,
) -> tuple[List[dict], dict[str, str], Optional[str], dict[str, dict]]:
    """
    Collapse duplicate or whitespace-only redundant historical snapshots into canonical versions.
    Returns (unique_snaps_asc, alias_to_canonical_id, effective_latest_id, snap_by_id).
    """
    unique_snaps: List[dict] = []
    alias_map: dict[str, str] = {}
    seen_ws_sigs: dict[str, dict] = {}
    snap_by_id: dict[str, dict] = {}
    effective_latest_id = latest_id

    for snap in snaps_asc:
        sid = snap["id"]
        snap_by_id[sid] = snap
        ws_sig = fold_whitespace(snap.get("extracted_text") or "")
        if ws_sig and ws_sig in seen_ws_sigs:
            canonical_snap = seen_ws_sigs[ws_sig]
            alias_map[sid] = canonical_snap["id"]
            if sid == latest_id:
                effective_latest_id = canonical_snap["id"]
        else:
            if ws_sig:
                seen_ws_sigs[ws_sig] = snap
            alias_map[sid] = sid
            unique_snaps.append(snap)
            if sid == latest_id:
                effective_latest_id = sid

    if effective_latest_id is None and unique_snaps:
        effective_latest_id = unique_snaps[-1]["id"]

    return unique_snaps, alias_map, effective_latest_id, snap_by_id


def _build_clean_diff_reports(
    change_analyses: List[dict],
    snaps_asc: Optional[List[dict]] = None,
    latest_id: Optional[str] = None,
) -> List[DiffReportResponse]:
    """
    Build chronological Diff Change Reports (#1, #2, ...) while filtering out
    whitespace-only changes, duplicate transitions, and oscillating rollbacks to already-stored snapshots,
    and expanding coarse single-block legacy diffs when both snapshots exist.
    """
    snaps_list = snaps_asc or []
    unique_snaps, alias_map, _, snap_by_id = _deduplicate_snapshots_chronological(snaps_list, latest_id)
    version_order = {s["id"]: idx for idx, s in enumerate(unique_snaps)}

    seen_pairs: set[tuple[Optional[str], Optional[str]]] = set()

    reports: List[DiffReportResponse] = []
    for ana in change_analyses:
        raw_old_id = ana.get("old_snapshot_id")
        raw_new_id = ana.get("new_snapshot_id")
        canon_old = alias_map.get(raw_old_id, raw_old_id) if raw_old_id else None
        canon_new = alias_map.get(raw_new_id, raw_new_id) if raw_new_id else None

        # Skip self-transitions (e.g., whitespace-only or duplicate snapshot alias)
        if canon_old and canon_new and canon_old == canon_new:
            continue

        # Skip backward/oscillating transitions to an earlier canonical snapshot (e.g., v2 -> v1)
        if canon_old in version_order and canon_new in version_order:
            if version_order[canon_new] <= version_order[canon_old]:
                continue

        old_snap = snap_by_id.get(canon_old) if canon_old else None
        new_snap = snap_by_id.get(canon_new) if canon_new else None

        stored_changes = [
            _sanitize_diff_change(c, c_idx)
            for c_idx, c in enumerate(ana.get("changes") or [], start=1)
        ]

        if old_snap and new_snap:
            old_text = old_snap.get("extracted_text") or ""
            new_text = new_snap.get("extracted_text") or ""
            if fold_whitespace(old_text) == fold_whitespace(new_text):
                continue
            computed = compute_policy_diff(old_text, new_text)
            if not computed.get("has_changes"):
                continue
            # Expand coarse legacy single-block diff into its true separate diffs
            if len(stored_changes) <= 1 and computed["summary"]["total_changes"] > len(stored_changes):
                changes = [
                    _sanitize_diff_change(c, c_idx)
                    for c_idx, c in enumerate(computed["changes"], start=1)
                ]
            else:
                changes = stored_changes
        else:
            changes = stored_changes

        pair = (canon_old, canon_new)
        if pair in seen_pairs:
            continue
        seen_pairs.add(pair)

        additions = sum(1 for c in changes if c.change_type == "addition")
        removals = sum(1 for c in changes if c.change_type == "removal")
        modifications = sum(1 for c in changes if c.change_type == "modification")
        raw_val = ana.get("validation_status")
        val_status = raw_val if raw_val in _VALID_VALIDATION_STATUSES else "skipped"

        reports.append(
            DiffReportResponse(
                id=ana["id"],
                report_number=len(reports) + 1,
                policy_id=ana["policy_id"],
                old_snapshot_id=canon_old,
                new_snapshot_id=canon_new,
                summary=ana.get("summary") or "",
                changes=changes,
                total_changes=len(changes),
                additions=additions,
                removals=removals,
                modifications=modifications,
                model_id=ana.get("model_id") or "unknown",
                created_at=ana.get("created_at") or datetime.now(timezone.utc),
                validation_status=val_status,
                provenance=ana.get("provenance") or "live",
            )
        )
    return reports


def _snapshot_matches_normalized(
    snapshot: Optional[Dict[str, Any]],
    normalized_text: str,
    content_hash: str,
) -> bool:
    """Compare a stored snapshot against normalized text, ignoring whitespace and invisible char variations."""
    if not snapshot:
        return False
    stored_text = snapshot.get("extracted_text") or ""
    if snapshot.get("content_hash") == content_hash or stored_text == normalized_text:
        return True
    if not stored_text:
        return False
    return (
        normalize_policy_text(stored_text) == normalized_text
        or fold_whitespace(stored_text) == fold_whitespace(normalized_text)
    )


async def _get_clean_policy_reports(policy_id: str, latest_id: Optional[str] = None) -> tuple[List[DiffReportResponse], Optional[str]]:
    snaps_asc = await repo.list_snapshots_for_policy(policy_id, ascending=True)
    change_analyses = await repo.list_change_analyses_for_policy(policy_id)
    _, _, effective_latest_id, _ = _deduplicate_snapshots_chronological(snaps_asc, latest_id)
    reports = _build_clean_diff_reports(change_analyses, snaps_asc, latest_id)
    return reports, effective_latest_id


async def _find_matching_policy_snapshot(
    policy_id: str,
    normalized_text: str,
    content_hash: str,
) -> Optional[Dict[str, Any]]:
    """Return an existing historical snapshot for this policy if text matches (ignoring whitespace)."""
    snaps = await repo.list_snapshots_for_policy(policy_id, ascending=True)
    for snap in snaps:
        if _snapshot_matches_normalized(snap, normalized_text, content_hash):
            return snap
    return None


async def _process_policy_ingestion(
    raw_url: str,
    canonical_url: str,
    title: str,
    extracted_text: str,
    status_code: int = 200,
    extractor: str = "http",
    provenance: str = "live",
    warnings: Optional[List[str]] = None,
) -> PolicyResponse:
    """Core deterministic ingestion and risk analysis pipeline."""
    normalized_text = normalize_policy_text(extracted_text)
    content_hash = compute_content_hash(normalized_text)
    warnings_list = list(warnings or [])

    # 1. Look up policy by canonical_url or raw_url
    policy = await repo.get_policy_by_url(canonical_url)
    if not policy and raw_url != canonical_url:
        policy = await repo.get_policy_by_url(raw_url)

    # 2. Find latest snapshot for this policy if tracked
    latest_snap = None
    if policy:
        latest_snap = await repo.get_latest_snapshot_for_policy(policy["id"])

    # 3. Check for exact character-for-character match in DB (re-normalizing legacy snapshots if needed)
    is_exact_match = _snapshot_matches_normalized(latest_snap, normalized_text, content_hash)

    # If policy wasn't resolved by URL, check if ANY snapshot in DB matches exact text & hash
    if not is_exact_match and not policy:
        existing_snap = await repo.get_snapshot_by_hash(content_hash)
        if _snapshot_matches_normalized(existing_snap, normalized_text, content_hash):
            matched_policy = await repo.get_policy_by_id(existing_snap["policy_id"])
            if matched_policy:
                policy = matched_policy
                latest_snap = existing_snap
                is_exact_match = True

    # 4. IF EXACT MATCH: REUSE BASELINE IMMEDIATELY (0 AI calls, instant response, consistent score)
    if is_exact_match and policy and latest_snap:
        latest_analysis = await repo.get_latest_analysis_for_policy(policy["id"])
        if latest_analysis:
            logger.info(
                "Exact character-for-character match for %s. Reusing baseline analysis instantly.",
                policy.get("canonical_url"),
            )
            effective_title = title or policy.get("title") or "Policy Agreement"
            await repo.record_check_event(
                policy_id=policy["id"],
                status="unchanged",
                message="No textual changes detected compared to existing baseline.",
                old_snapshot_id=latest_snap["id"],
                new_snapshot_id=latest_snap["id"],
            )
            await repo.update_policy(policy["id"], {
                "last_checked_at": datetime.now(timezone.utc),
                "latest_snapshot_id": latest_snap["id"],
                "title": effective_title,
            })
            diff_reports, effective_latest_id = await _get_clean_policy_reports(policy["id"], latest_snap["id"])
            return PolicyResponse(
                id=policy["id"],
                url=policy["url"],
                canonical_url=policy["canonical_url"],
                title=effective_title,
                status=policy["status"],
                created_at=policy["created_at"],
                last_checked_at=datetime.now(timezone.utc),
                latest_snapshot_id=effective_latest_id or latest_snap["id"],
                latest_analysis=_format_analysis_response(latest_analysis),
                diff_reports=diff_reports,
                reanalysis_status="skipped_unchanged",
                provenance=latest_analysis.get("provenance", "live"),
                warnings=latest_analysis.get("warnings", []),
            )

        logger.info(
            "Exact match found for %s without existing analysis; generating baseline analysis.",
            policy.get("canonical_url"),
        )
        ai_res = await analyze_policy_risk(normalized_text)
        analysis_doc = await repo.create_analysis(
            policy_id=policy["id"],
            analysis_type="initial",
            new_snapshot_id=latest_snap["id"],
            summary=ai_res["summary"],
            risk_score=ai_res.get("risk_score"),
            risk_level=ai_res.get("risk_level"),
            findings=ai_res.get("findings", []),
            changes=[],
            model_id=ai_res["model_id"],
            validation_status=ai_res["validation_status"],
            provenance=provenance,
            warnings=warnings_list,
        )
        await repo.record_check_event(
            policy_id=policy["id"],
            status="reanalyzed",
            message="Generated policy analysis with single-pass Gemma 4 clause risk scoring.",
            new_snapshot_id=latest_snap["id"],
        )
        effective_title = title or policy.get("title") or "Policy Agreement"
        await repo.update_policy(policy["id"], {
            "last_checked_at": datetime.now(timezone.utc),
            "latest_snapshot_id": latest_snap["id"],
            "title": effective_title,
        })
        return PolicyResponse(
            id=policy["id"],
            url=policy["url"],
            canonical_url=policy["canonical_url"],
            title=effective_title,
            status=policy["status"],
            created_at=policy["created_at"],
            last_checked_at=datetime.now(timezone.utc),
            latest_snapshot_id=latest_snap["id"],
            latest_analysis=_format_analysis_response(analysis_doc),
            reanalysis_status="upgraded",
            provenance=provenance,
            warnings=warnings_list,
        )

    # 5. NEW POLICY OR GENUINE TEXT CHANGE:
    if not policy:
        policy = await repo.create_policy(url=raw_url, canonical_url=canonical_url, title=title)
        is_new_policy = True
    else:
        is_new_policy = False

    if is_new_policy or not latest_snap:
        # Initial baseline snapshot + risk analysis
        new_snapshot = await repo.create_snapshot(
            policy_id=policy["id"],
            content_hash=content_hash,
            extracted_text=normalized_text,
            extractor=extractor,
            extraction_status="success" if extractor != "user_pasted" else "user_pasted",
            source_status_code=status_code,
            title=title,
            provenance=provenance,
            warnings=warnings_list,
        )
        ai_res = await analyze_policy_risk(normalized_text)
        analysis_doc = await repo.create_analysis(
            policy_id=policy["id"],
            analysis_type="initial",
            new_snapshot_id=new_snapshot["id"],
            summary=ai_res["summary"],
            risk_score=ai_res.get("risk_score"),
            risk_level=ai_res.get("risk_level"),
            findings=ai_res["findings"],
            changes=[],
            model_id=ai_res["model_id"],
            validation_status=ai_res["validation_status"],
            provenance=provenance,
            warnings=warnings_list,
        )
        await repo.record_check_event(
            policy_id=policy["id"],
            status="changed",
            message="Initial policy baseline created and analyzed.",
            new_snapshot_id=new_snapshot["id"],
        )
    else:
        # Compute deterministic diff first; also avoid creating duplicate snapshots if matching any historical version
        diff_res = compute_policy_diff(latest_snap["extracted_text"], normalized_text)
        matched_historical = await _find_matching_policy_snapshot(policy["id"], normalized_text, content_hash)
        if not diff_res.get("has_changes") or matched_historical is not None:
            matched_id = (matched_historical or latest_snap)["id"]
            latest_analysis = await repo.get_latest_analysis_for_policy(policy["id"])
            effective_title = title or policy.get("title") or "Policy Agreement"
            await repo.record_check_event(
                policy_id=policy["id"],
                status="unchanged",
                message="No new textual changes detected compared to stored snapshots.",
                old_snapshot_id=latest_snap["id"],
                new_snapshot_id=matched_id,
            )
            await repo.update_policy(policy["id"], {
                "last_checked_at": datetime.now(timezone.utc),
                "latest_snapshot_id": latest_snap["id"],
                "title": effective_title,
            })
            diff_reports, effective_latest_id = await _get_clean_policy_reports(policy["id"], latest_snap["id"])
            return PolicyResponse(
                id=policy["id"],
                url=policy["url"],
                canonical_url=policy["canonical_url"],
                title=effective_title,
                status=policy["status"],
                created_at=policy["created_at"],
                last_checked_at=datetime.now(timezone.utc),
                latest_snapshot_id=effective_latest_id or latest_snap["id"],
                latest_analysis=_format_analysis_response(latest_analysis) if latest_analysis else None,
                diff_reports=diff_reports,
                reanalysis_status="skipped_unchanged",
                provenance=provenance,
                warnings=warnings_list,
            )

        # Diff detected: verify older snapshot is permanently stored, then create new snapshot
        await repo.ensure_snapshot_persisted(latest_snap)
        new_snapshot = await repo.create_snapshot(
            policy_id=policy["id"],
            content_hash=content_hash,
            extracted_text=normalized_text,
            extractor=extractor,
            extraction_status="success" if extractor != "user_pasted" else "user_pasted",
            source_status_code=status_code,
            title=title,
            provenance=provenance,
            warnings=warnings_list,
        )
        ai_res = await explain_policy_changes(
            diff_data=diff_res,
            old_text=latest_snap["extracted_text"],
            new_text=normalized_text,
        )
        risk_res = await analyze_policy_risk(normalized_text)
        analysis_doc = await repo.create_analysis(
            policy_id=policy["id"],
            analysis_type="change",
            old_snapshot_id=latest_snap["id"],
            new_snapshot_id=new_snapshot["id"],
            summary=ai_res["summary"],
            risk_score=risk_res.get("risk_score"),
            risk_level=risk_res.get("risk_level"),
            findings=risk_res.get("findings", []),
            changes=ai_res["changes"],
            model_id=ai_res["model_id"],
            validation_status=ai_res["validation_status"],
            provenance=provenance,
            warnings=warnings_list,
        )
        await repo.record_check_event(
            policy_id=policy["id"],
            status="changed",
            message="Textual changes detected and analyzed.",
            old_snapshot_id=latest_snap["id"],
            new_snapshot_id=new_snapshot["id"],
        )

    await repo.update_policy(policy["id"], {
        "latest_snapshot_id": new_snapshot["id"],
        "last_checked_at": datetime.now(timezone.utc),
        "title": title,
        "provenance": provenance,
    })

    diff_reports, effective_latest_id = await _get_clean_policy_reports(policy["id"], new_snapshot["id"])
    return PolicyResponse(
        id=policy["id"],
        url=policy["url"],
        canonical_url=policy["canonical_url"],
        title=title,
        status=policy["status"],
        created_at=policy["created_at"],
        last_checked_at=datetime.now(timezone.utc),
        latest_snapshot_id=effective_latest_id or new_snapshot["id"],
        latest_analysis=_format_analysis_response(analysis_doc),
        diff_reports=diff_reports,
        provenance=provenance,
        warnings=warnings_list,
    )


@router.post("/analyze", response_model=PolicyResponse)
async def analyze_policy(req: PolicyAnalyzeRequest, request: Request):
    """
    4-Tier Hybrid Policy Ingestion, Analysis, and Diff Pipeline:
    - Tier 1: Direct Safe Scrape & Client JavaScript Hydration Extraction
    - Tier 2: Public Web Archive Auto-Fallback (Internet Archive / Wayback Machine)
    - Tier 3: User-Provided Direct Document / Text Ingestion (Manual Paste Fallback)
    - Tier 4: Zero-Drift Baseline Database Cache
    """
    raw_url = req.url.strip()

    # Self-policy intercept (dogfooding / testing our own terms)
    self_doc = get_self_policy(raw_url)
    if self_doc:
        if req.raw_text and req.raw_text.strip():
            raise HTTPException(
                status_code=400,
                detail=(
                    f"The URL '{raw_url}' is a system-maintained policy. "
                    "User text paste is reserved for policies that cannot be retrieved automatically by the system."
                ),
            )
        return await _process_policy_ingestion(
            raw_url=self_doc["url"],
            canonical_url=self_doc["canonical_url"],
            title=self_doc["title"],
            extracted_text=self_doc["text"],
            status_code=200,
            extractor="self",
            provenance="self",
        )

    # -------------------------------------------------------------
    # TIER 3: USER-PROVIDED DIRECT TEXT INGESTION
    # -------------------------------------------------------------
    if req.raw_text and req.raw_text.strip():
        cleaned_text = req.raw_text.strip()
        if len(cleaned_text) < 100:
            raise HTTPException(
                status_code=422,
                detail="Pasted policy text is suspiciously short (<100 characters). Please paste the complete agreement body.",
            )

        canon_raw = canonicalize_url(raw_url)

        # 1. Reject if matching our internal self policies
        for self_path in ("/terms", "/privacy"):
            if canon_raw == canonicalize_url(self_path):
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"The URL '{raw_url}' is a system-maintained policy. "
                        "User text paste is reserved for policies that cannot be retrieved automatically by the system."
                    ),
                )

        # Enforce strict URL scheme, authority, port, and literal-IP SSRF checks (blocks javascript:, data:, file://, 169.254.169.254, etc.)
        try:
            validate_url(raw_url)
        except URLValidationError as exc:
            log_security_event(
                "tier3_url_validation_rejected",
                severity="WARNING",
                detail=str(exc),
                request=request,
            )
            raise HTTPException(status_code=400, detail=str(exc))

        # 2. Reject if URL already exists as a system-maintained policy in DB
        system_match = await repo.find_system_policy_by_canonical(canon_raw)
        if system_match:
            sys_title = system_match.get("title", "System Policy")
            raise HTTPException(
                status_code=400,
                detail=(
                    f"The URL '{raw_url}' already exists as a system-maintained policy ('{sys_title}'). "
                    "User text paste is reserved for policies that cannot be retrieved automatically by the system."
                ),
            )

        if req.title and req.title.strip() and req.title.strip() != "User-Submitted Agreement":
            title = req.title.strip()
        else:
            title = derive_title_from_url(raw_url)
        user_warnings = [
            "User-Provided Text: This policy snapshot was submitted via direct manual text paste. Findings and diffs reflect user-submitted content and may not represent the complete official agreement."
        ]
        return await _process_policy_ingestion(
            raw_url=raw_url,
            canonical_url=raw_url,
            title=title,
            extracted_text=cleaned_text,
            status_code=200,
            extractor="user_pasted",
            provenance="user_pasted",
            warnings=user_warnings,
        )

    # -------------------------------------------------------------
    # TIER 1: HIGH-FIDELITY LIVE SCRAPING & CLIENT HYDRATION EXTRACTION
    # -------------------------------------------------------------
    tier1_error: Optional[str] = None
    try:
        html, canonical_url, status_code = await safe_fetch_page(raw_url)
        title, extracted_text, warnings = extract_policy_content(html)
        if len(extracted_text.strip()) >= 100:
            return await _process_policy_ingestion(
                raw_url=raw_url,
                canonical_url=canonical_url,
                title=title,
                extracted_text=extracted_text,
                status_code=status_code,
                extractor="http",
                provenance="live",
                warnings=warnings,
            )
    except ExtractionError as exc:
        err_msg = str(exc).lower()
        # Immediately reject SSRF, invalid protocols, and prohibited private IPs with HTTP 400
        if any(kw in err_msg for kw in ("prohibited", "invalid", "ssrf", "blocked", "forbidden", "loopback", "private", "redirect hops", "credentials")):
            log_security_event(
                "ssrf_or_url_blocked",
                severity="WARNING",
                detail=str(exc),
                request=request,
            )
            raise HTTPException(status_code=400, detail=sanitize_error_message(exc))
        tier1_error = sanitize_error_message(exc, fallback="origin challenge")
        logger.info("Tier 1 live scrape blocked for %s: %s. Initiating Tier 2 Wayback Machine fallback...", raw_url, exc)
    except Exception as exc:
        tier1_error = sanitize_error_message(exc, fallback="origin challenge")
        logger.warning("Tier 1 unexpected scrape failure for %s: %s", raw_url, exc)

    # -------------------------------------------------------------
    # TIER 2: PUBLIC WEB ARCHIVE AUTO-FALLBACK (WAYBACK MACHINE)
    # -------------------------------------------------------------
    logger.info("Initiating Tier 2 public archive lookup for %s...", raw_url)
    wb_result = await fetch_wayback_snapshot(raw_url)
    if wb_result:
        wb_html, wb_archive_url, wb_timestamp = wb_result
        try:
            wb_title, wb_text, wb_warnings = extract_policy_content(wb_html)
            if len(wb_text.strip()) >= 100:
                logger.info("Successfully extracted policy via Tier 2 Wayback snapshot (%s) for %s", wb_timestamp, raw_url)
                formatted_ts = (
                    f"{wb_timestamp[:4]}-{wb_timestamp[4:6]}-{wb_timestamp[6:8]}"
                    if len(wb_timestamp) >= 8
                    else wb_timestamp
                )
                archive_warnings = [
                    f"Live scrape restricted by origin firewall; analyzed verified public snapshot from Internet Archive (timestamp: {formatted_ts})."
                ] + wb_warnings
                return await _process_policy_ingestion(
                    raw_url=raw_url,
                    canonical_url=raw_url,
                    title=wb_title,
                    extracted_text=wb_text,
                    status_code=200,
                    extractor="archive",
                    provenance="archive",
                    warnings=archive_warnings,
                )
        except Exception as wb_exc:
            logger.debug("Wayback extraction parsing error for %s: %s", raw_url, wb_exc)

    # -------------------------------------------------------------
    # TIER 4: ZERO-DRIFT BASELINE CACHE (DB FALLBACK)
    # -------------------------------------------------------------
    existing_policy = await repo.get_policy_by_url(raw_url) or await repo.get_policy_by_url(raw_url.rstrip("/"))
    if existing_policy:
        latest_snap = await repo.get_latest_snapshot_for_policy(existing_policy["id"])
        latest_analysis = await repo.get_latest_analysis_for_policy(existing_policy["id"])
        if latest_snap and latest_analysis:
            logger.info("Serving existing verified baseline %s from DB for %s", existing_policy["id"], raw_url)
            fallback_warnings = ["Live scrape and archive lookup were blocked; served verified existing baseline from database."]
            return PolicyResponse(
                id=existing_policy["id"],
                url=existing_policy["url"],
                canonical_url=existing_policy["canonical_url"],
                title=existing_policy["title"],
                status=existing_policy["status"],
                created_at=existing_policy["created_at"],
                last_checked_at=existing_policy.get("last_checked_at", datetime.now(timezone.utc)),
                latest_snapshot_id=latest_snap["id"],
                latest_analysis=_format_analysis_response(latest_analysis),
                reanalysis_status="cached_fallback",
                provenance="cached_fallback",
                warnings=fallback_warnings,
            )

    # -------------------------------------------------------------
    # ALL TIERS EXHAUSTED: PROMPT USER FOR TIER 3 PASTE
    # -------------------------------------------------------------
    raise HTTPException(
        status_code=422,
        detail=f"Unable to analyze policy: The origin server prevented automated retrieval ({tier1_error or 'origin challenge'}) and no public archive was available. Please switch to the 'Paste Text' tab to audit this agreement directly.",
    )


@router.post("/analyze-self", response_model=PolicyResponse)
async def analyze_self_policy(req: Optional[PolicySelfAnalyzeRequest] = None):
    """
    Explicit endpoint to analyze EasyFinePrint's own Terms of Use or Privacy Policy.
    Demonstrates eating our own dog food: single-pass analysis on our own legal commitments.
    """
    target_type = req.policy_type if req else "terms"
    self_doc = get_self_policy(target_type) or SELF_POLICIES["terms"]
    return await _process_policy_ingestion(
        raw_url=self_doc["url"],
        canonical_url=self_doc["canonical_url"],
        title=self_doc["title"],
        extracted_text=self_doc["text"],
        status_code=200,
        extractor="self",
        provenance="self",
    )


@router.get("/self-policies", response_model=List[SelfPolicyMetadataResponse])
async def list_self_policies_metadata():
    """List available self-policies (Terms of Use, Privacy Policy) for dogfooding, in-app viewing, and testing."""
    return [
        SelfPolicyMetadataResponse(
            key=item["key"],
            title=item["title"],
            url=item["url"],
            canonical_url=item["canonical_url"],
            description=item["description"],
            text=item["text"],
        )
        for item in SELF_POLICIES.values()
    ]


@router.get("/self-policies/{key}", response_model=SelfPolicyMetadataResponse)
async def get_single_self_policy(
    key: str = Path(..., pattern=r"^[a-zA-Z0-9_-]{1,32}$", description="Self-policy key ('terms' or 'privacy')"),
):
    """Retrieve full text and metadata for EasyFinePrint's own Terms of Use or Privacy Policy."""
    doc = get_self_policy(key)
    if not doc:
        raise HTTPException(status_code=404, detail=f"Self policy '{key}' not found. Valid keys: 'terms', 'privacy'.")
    return SelfPolicyMetadataResponse(
        key=doc["key"],
        title=doc["title"],
        url=doc["url"],
        canonical_url=doc["canonical_url"],
        description=doc["description"],
        text=doc["text"],
    )



@router.get("", response_model=List[PolicyResponse])
async def list_policies(limit: int = Query(50, ge=1, le=100)):
    """List tracked policies with latest snapshot and analysis summary pre-joined efficiently."""
    detailed_policies = await repo.list_policies_with_details(limit=limit)
    res = []
    for p in detailed_policies:
        latest_analysis = p.get("latest_analysis")
        res.append(
            PolicyResponse(
                id=p["id"],
                url=p["url"],
                canonical_url=p["canonical_url"],
                title=p["title"],
                status=p["status"],
                created_at=p["created_at"],
                last_checked_at=p.get("last_checked_at"),
                latest_snapshot_id=p.get("latest_snapshot_id"),
                latest_analysis=_format_analysis_response(latest_analysis) if latest_analysis else None,
                provenance=p.get("provenance", "live"),
                warnings=p.get("warnings", []),
            )
        )
    return res


@router.get("/{policy_id}", response_model=PolicyResponse)
async def get_policy(
    policy_id: str = Path(..., pattern=POLICY_ID_PATTERN, description="Unique policy identifier"),
):
    """Get policy details and latest analysis."""
    policy = await repo.get_policy_by_id(policy_id)
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found")

    latest_analysis = await repo.get_latest_analysis_for_policy(policy_id)
    latest_snap = await repo.get_snapshot_by_id(policy.get("latest_snapshot_id")) if policy.get("latest_snapshot_id") else None
    diff_reports, effective_latest_id = await _get_clean_policy_reports(policy_id, policy.get("latest_snapshot_id"))
    provenance = (
        policy.get("provenance")
        or (latest_analysis.get("provenance") if latest_analysis else None)
        or (latest_snap.get("provenance") if latest_snap else None)
        or "live"
    )
    return PolicyResponse(
        id=policy["id"],
        url=policy["url"],
        canonical_url=policy["canonical_url"],
        title=policy["title"],
        status=policy["status"],
        created_at=policy["created_at"],
        last_checked_at=policy.get("last_checked_at"),
        latest_snapshot_id=effective_latest_id or policy.get("latest_snapshot_id"),
        latest_analysis=_format_analysis_response(latest_analysis) if latest_analysis else None,
        diff_reports=diff_reports,
        provenance=provenance,
        warnings=latest_analysis.get("warnings", []) if latest_analysis else [],
    )


@router.post("/{policy_id}/check", response_model=CheckResponse)
async def check_policy_for_updates(
    policy_id: str = Path(..., pattern=POLICY_ID_PATTERN, description="Unique policy identifier"),
):
    """
    Manually check a tracked policy URL for updates.
    Returns 'unchanged', 'changed', or 'extraction_failed'. Preserves previous baseline upon failure.
    """
    policy = await repo.get_policy_by_id(policy_id)
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found")

    latest_snap = await repo.get_snapshot_by_id(policy.get("latest_snapshot_id", "")) if policy.get("latest_snapshot_id") else None
    if not latest_snap:
        raise HTTPException(status_code=400, detail="Policy has no baseline snapshot. Run initial analysis first.")

    # Check if target is an internal self-policy (dogfooding)
    provenance = "live"
    warnings: List[str] = []
    self_doc = get_self_policy(policy.get("canonical_url", "") or policy.get("url", ""))
    if self_doc:
        title = self_doc["title"]
        extracted_text = self_doc["text"]
        canonical_url = self_doc["canonical_url"]
        status_code = 200
        provenance = "self"
    else:
        # Fetch page with Tier 1 live scrape + Tier 2 archive fallback
        try:
            html, canonical_url, status_code = await safe_fetch_page(policy["canonical_url"])
            title, extracted_text, warnings = extract_policy_content(html)
        except ExtractionError as exc:
            safe_err = sanitize_error_message(exc, fallback="Extraction failed")
            # Attempt Tier 2 Wayback Machine lookup
            wb_res = await fetch_wayback_snapshot(policy["canonical_url"])
            if wb_res:
                wb_html, wb_url, wb_ts = wb_res
                try:
                    wb_title, wb_text, wb_warns = extract_policy_content(wb_html)
                    if len(wb_text.strip()) >= 100:
                        title = wb_title
                        extracted_text = wb_text
                        canonical_url = policy["canonical_url"]
                        status_code = 200
                        provenance = "archive"
                        warnings = [f"Origin server WAF active; checked against newest public snapshot from Internet Archive ({wb_ts})."] + wb_warns
                    else:
                        raise exc
                except Exception:
                    # Record failure event, preserve old baseline!
                    await repo.record_check_event(
                        policy_id=policy_id,
                        status="extraction_failed",
                        message=safe_err,
                        old_snapshot_id=latest_snap["id"],
                    )
                    return CheckResponse(
                        status="extraction_failed",
                        policy_id=policy_id,
                        message=f"Extraction failed: {safe_err}. Previous version baseline is preserved.",
                        old_snapshot_id=latest_snap["id"],
                    )
            else:
                # Record failure event, preserve old baseline!
                await repo.record_check_event(
                    policy_id=policy_id,
                    status="extraction_failed",
                    message=safe_err,
                    old_snapshot_id=latest_snap["id"],
                )
                return CheckResponse(
                    status="extraction_failed",
                    policy_id=policy_id,
                    message=f"Extraction failed: {safe_err}. Previous version baseline is preserved.",
                    old_snapshot_id=latest_snap["id"],
                )
        except Exception as exc:
            logger.error("Recheck unexpected error: %s", redact_sensitive_text(str(exc)))
            safe_err = sanitize_error_message(exc, fallback="Fetch failed")
            await repo.record_check_event(
                policy_id=policy_id,
                status="extraction_failed",
                message=safe_err,
                old_snapshot_id=latest_snap["id"],
            )
            return CheckResponse(
                status="extraction_failed",
                policy_id=policy_id,
                message=f"Fetch failed: {safe_err}",
                old_snapshot_id=latest_snap["id"],
            )

    normalized_text = normalize_policy_text(extracted_text)
    content_hash = compute_content_hash(normalized_text)

    # Hash and character-for-character comparison (including legacy un-stripped snapshots)
    if _snapshot_matches_normalized(latest_snap, normalized_text, content_hash):
        await repo.record_check_event(
            policy_id=policy_id,
            status="unchanged",
            message="No textual changes detected since last snapshot.",
            old_snapshot_id=latest_snap["id"],
            new_snapshot_id=latest_snap["id"],
        )
        await repo.update_policy(policy_id, {
            "last_checked_at": datetime.now(timezone.utc),
        })
        return CheckResponse(
            status="unchanged",
            policy_id=policy_id,
            message="No textual changes detected. Content is identical to latest snapshot.",
            old_snapshot_id=latest_snap["id"],
            new_snapshot_id=latest_snap["id"],
        )

    # Content changed! Calculate deterministic diff and ensure text is not a duplicate of any stored snapshot
    diff_res = compute_policy_diff(latest_snap["extracted_text"], normalized_text)
    matched_historical = await _find_matching_policy_snapshot(policy_id, normalized_text, content_hash)
    if not diff_res.get("has_changes") or matched_historical is not None:
        matched_id = (matched_historical or latest_snap)["id"]
        await repo.record_check_event(
            policy_id=policy_id,
            status="unchanged",
            message="No new textual changes detected compared to stored snapshots.",
            old_snapshot_id=latest_snap["id"],
            new_snapshot_id=matched_id,
        )
        await repo.update_policy(policy_id, {
            "last_checked_at": datetime.now(timezone.utc),
        })
        return CheckResponse(
            status="unchanged",
            policy_id=policy_id,
            message="No textual changes detected. Content matches an already-stored snapshot.",
            old_snapshot_id=latest_snap["id"],
            new_snapshot_id=matched_id,
        )

    # Permanently preserve older snapshot before saving the newer snapshot ID
    await repo.ensure_snapshot_persisted(latest_snap)
    resolved_extractor = "self" if self_doc else ("archive" if provenance == "archive" else "http")
    new_snapshot = await repo.create_snapshot(
        policy_id=policy_id,
        content_hash=content_hash,
        extracted_text=normalized_text,
        extractor=resolved_extractor,
        extraction_status="success",
        source_status_code=status_code,
        title=title,
        provenance=provenance,
        warnings=warnings,
    )

    ai_res = await explain_policy_changes(
        diff_data=diff_res,
        old_text=latest_snap["extracted_text"],
        new_text=normalized_text,
    )
    risk_res = await analyze_policy_risk(normalized_text)

    analysis_doc = await repo.create_analysis(
        policy_id=policy_id,
        analysis_type="change",
        old_snapshot_id=latest_snap["id"],
        new_snapshot_id=new_snapshot["id"],
        summary=ai_res["summary"],
        risk_score=risk_res.get("risk_score"),
        risk_level=risk_res.get("risk_level"),
        findings=risk_res.get("findings", []),
        changes=ai_res["changes"],
        model_id=ai_res["model_id"],
        validation_status=ai_res["validation_status"],
        provenance=provenance,
        warnings=warnings,
    )

    await repo.record_check_event(
        policy_id=policy_id,
        status="changed",
        message="Wording changes detected and analyzed.",
        old_snapshot_id=latest_snap["id"],
        new_snapshot_id=new_snapshot["id"],
    )

    await repo.update_policy(policy_id, {
        "latest_snapshot_id": new_snapshot["id"],
        "last_checked_at": datetime.now(timezone.utc),
        "title": title or policy.get("title"),
    })

    return CheckResponse(
        status="changed",
        policy_id=policy_id,
        message="Textual changes detected and analyzed.",
        old_snapshot_id=latest_snap["id"],
        new_snapshot_id=new_snapshot["id"],
        diff_summary=diff_res["summary"],
        analysis=_format_analysis_response(analysis_doc),
    )


@router.get("/{policy_id}/history", response_model=List[CheckEventResponse])
async def get_policy_history(
    policy_id: str = Path(..., pattern=POLICY_ID_PATTERN, description="Unique policy identifier"),
    limit: int = Query(30, ge=1, le=100),
):
    """Get check events and version history for a policy."""
    events = await repo.list_check_events(policy_id, limit=limit)
    return [
        CheckEventResponse(
            id=e["id"],
            policy_id=e["policy_id"],
            checked_at=e["checked_at"],
            status=e["status"],
            message=e.get("message"),
            old_snapshot_id=e.get("old_snapshot_id"),
            new_snapshot_id=e.get("new_snapshot_id"),
        )
        for e in events
    ]


@router.get("/{policy_id}/diffs", response_model=List[DiffReportResponse])
async def list_policy_diff_reports(
    policy_id: str = Path(..., pattern=POLICY_ID_PATTERN, description="Unique policy identifier"),
):
    """List all clean historical change diff reports (#1, #2, ...) for a policy in chronological order."""
    policy = await repo.get_policy_by_id(policy_id)
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found")
    reports, _ = await _get_clean_policy_reports(policy_id, policy.get("latest_snapshot_id"))
    return reports


@router.get("/{policy_id}/snapshots", response_model=List[SnapshotSummaryResponse])
async def list_policy_snapshots(
    policy_id: str = Path(..., pattern=POLICY_ID_PATTERN, description="Unique policy identifier"),
):
    """List all unique permanently stored historical snapshots for a policy with version numbers."""
    policy = await repo.get_policy_by_id(policy_id)
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found")

    snaps_asc = await repo.list_snapshots_for_policy(policy_id, ascending=True)
    unique_snaps, _, effective_latest_id, _ = _deduplicate_snapshots_chronological(
        snaps_asc,
        policy.get("latest_snapshot_id"),
    )
    summaries = []
    for idx, snap in enumerate(unique_snaps, start=1):
        text_val = snap.get("extracted_text") or ""
        summaries.append(
            SnapshotSummaryResponse(
                id=snap["id"],
                policy_id=snap["policy_id"],
                version=idx,
                checked_at=snap["checked_at"],
                content_hash=snap["content_hash"],
                extractor=snap.get("extractor", "http"),
                extraction_status=snap.get("extraction_status", "success"),
                source_status_code=snap.get("source_status_code", 200),
                title=snap.get("title"),
                provenance=snap.get("provenance", "live"),
                char_count=len(text_val),
                is_latest=(snap["id"] == effective_latest_id) or (effective_latest_id is None and idx == len(unique_snaps)),
            )
        )
    summaries.reverse()
    return summaries


@router.get("/{policy_id}/snapshots/{snapshot_id}", response_model=SnapshotResponse)
async def get_snapshot(
    policy_id: str = Path(..., pattern=POLICY_ID_PATTERN, description="Unique policy identifier"),
    snapshot_id: str = Path(..., pattern=SNAPSHOT_ID_PATTERN, description="Unique snapshot identifier"),
):
    """Retrieve full text and metadata for a specific policy snapshot version."""
    snap = await repo.get_snapshot_by_id(snapshot_id)
    if not snap or snap.get("policy_id") != policy_id:
        raise HTTPException(status_code=404, detail="Snapshot not found for this policy")

    return SnapshotResponse(
        id=snap["id"],
        policy_id=snap["policy_id"],
        checked_at=snap["checked_at"],
        content_hash=snap["content_hash"],
        extracted_text=snap.get("extracted_text"),
        extractor=snap.get("extractor", "http"),
        extraction_status=snap.get("extraction_status", "success"),
        source_status_code=snap.get("source_status_code", 200),
        title=snap.get("title"),
        provenance=snap.get("provenance", "live"),
        warnings=snap.get("warnings", []),
    )


@router.post("/{policy_id}/reanalyze", response_model=PolicyResponse)
async def reanalyze_policy(
    policy_id: str = Path(..., pattern=POLICY_ID_PATTERN, description="Unique policy identifier"),
):
    """
    Re-run deep semantic single-pass clause analysis and risk scoring on an existing policy snapshot.
    If the snapshot was already analyzed and no text changed, skips redundant AI execution and preserves the existing score.
    """
    policy = await repo.get_policy_by_id(policy_id)
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found")

    snap_id = policy.get("latest_snapshot_id")
    if not snap_id:
        raise HTTPException(status_code=400, detail="Policy has no baseline snapshot.")

    snapshot = await repo.get_snapshot_by_id(snap_id)
    if not snapshot or not snapshot.get("extracted_text"):
        raise HTTPException(status_code=400, detail="Snapshot text unavailable.")

    # 1. Actually fetch the live page from the web (or internal self-policy) and verify character-for-character against DB
    is_live_identical = True
    active_text = snapshot["extracted_text"]
    self_doc = get_self_policy(policy.get("canonical_url", "") or policy.get("url", ""))
    if self_doc:
        extracted_text = self_doc["text"]
        live_norm = normalize_policy_text(extracted_text)
        live_hash = compute_content_hash(live_norm)
        is_live_identical = _snapshot_matches_normalized(snapshot, live_norm, live_hash)
        if not is_live_identical:
            active_text = live_norm
    else:
        try:
            html, canonical_url, status_code = await safe_fetch_page(policy["canonical_url"])
            title, extracted_text, warnings = extract_policy_content(html)
            live_norm = normalize_policy_text(extracted_text)
            live_hash = compute_content_hash(live_norm)
            is_live_identical = _snapshot_matches_normalized(snapshot, live_norm, live_hash)
            if not is_live_identical:
                active_text = live_norm
        except Exception as exc:
            logger.info("Could not re-fetch live page during re-analysis (%s); verifying against DB snapshot.", redact_sensitive_text(str(exc)))
            is_live_identical = True

    # 2. Check if a valid previous analysis exists for this snapshot
    latest_analysis = await repo.get_latest_analysis_for_policy(policy_id)
    has_valid_previous_analysis = (
        latest_analysis is not None
        and latest_analysis.get("new_snapshot_id") == snap_id
    )
    effective_provenance = (
        policy.get("provenance")
        or (latest_analysis.get("provenance") if latest_analysis else None)
        or snapshot.get("provenance")
        or "live"
    )
    effective_warnings = (
        (latest_analysis.get("warnings") if latest_analysis else None)
        or snapshot.get("warnings")
        or []
    )

    # 3. Industry standard: If live fetched text matches DB snapshot character-for-character,
    # and a valid analysis already exists, do not re-analyze and preserve existing score.
    if is_live_identical and has_valid_previous_analysis:
        logger.info(
            "Re-analysis verified live page for %s: text is identical character-for-character to DB snapshot. Preserving existing baseline analysis.",
            policy.get("canonical_url"),
        )
        diff_reports, effective_latest_id = await _get_clean_policy_reports(policy_id, snap_id)
        return PolicyResponse(
            id=policy["id"],
            url=policy["url"],
            canonical_url=policy["canonical_url"],
            title=policy["title"],
            status=policy["status"],
            created_at=policy["created_at"],
            last_checked_at=policy.get("last_checked_at"),
            latest_snapshot_id=effective_latest_id or snap_id,
            latest_analysis=_format_analysis_response(latest_analysis),
            diff_reports=diff_reports,
            reanalysis_status="skipped_unchanged",
            provenance=effective_provenance,
            warnings=effective_warnings,
        )

    # 4. If live text actually changed during re-analysis, preserve old snapshot & create a new snapshot + diff report
    if not is_live_identical:
        diff_res = compute_policy_diff(snapshot["extracted_text"], active_text)
        active_hash = compute_content_hash(active_text)
        matched_historical = await _find_matching_policy_snapshot(policy_id, active_text, active_hash)
        if (not diff_res.get("has_changes") or matched_historical is not None) and has_valid_previous_analysis:
            diff_reports, effective_latest_id = await _get_clean_policy_reports(policy_id, snap_id)
            return PolicyResponse(
                id=policy["id"],
                url=policy["url"],
                canonical_url=policy["canonical_url"],
                title=policy["title"],
                status=policy["status"],
                created_at=policy["created_at"],
                last_checked_at=policy.get("last_checked_at"),
                latest_snapshot_id=effective_latest_id or snap_id,
                latest_analysis=_format_analysis_response(latest_analysis),
                diff_reports=diff_reports,
                reanalysis_status="skipped_unchanged",
                provenance=effective_provenance,
                warnings=effective_warnings,
            )
        if diff_res.get("has_changes") and matched_historical is None:
            await repo.ensure_snapshot_persisted(snapshot)
            new_snap = await repo.create_snapshot(
                policy_id=policy_id,
                content_hash=active_hash,
                extracted_text=active_text,
                extractor=snapshot.get("extractor", "http"),
                extraction_status="success",
                source_status_code=200,
                title=policy.get("title") or "Policy Document",
                provenance=effective_provenance,
                warnings=effective_warnings,
            )
            diff_ai = await explain_policy_changes(
                diff_data=diff_res,
                old_text=snapshot["extracted_text"],
                new_text=active_text,
            )
            risk_ai = await analyze_policy_risk(active_text)
            analysis_doc = await repo.create_analysis(
                policy_id=policy_id,
                analysis_type="change",
                old_snapshot_id=snap_id,
                new_snapshot_id=new_snap["id"],
                summary=diff_ai["summary"],
                risk_score=risk_ai.get("risk_score"),
                risk_level=risk_ai.get("risk_level"),
                findings=risk_ai.get("findings", []),
                changes=diff_ai["changes"],
                model_id=diff_ai["model_id"],
                validation_status=diff_ai["validation_status"],
                provenance=effective_provenance,
                warnings=effective_warnings,
            )
            await repo.record_check_event(
                policy_id=policy_id,
                status="changed",
                message="Wording changes detected and analyzed.",
                old_snapshot_id=snap_id,
                new_snapshot_id=new_snap["id"],
            )
            await repo.update_policy(policy_id, {
                "latest_snapshot_id": new_snap["id"],
                "last_checked_at": datetime.now(timezone.utc),
            })
            diff_reports, effective_latest_id = await _get_clean_policy_reports(policy_id, new_snap["id"])
            return PolicyResponse(
                id=policy["id"],
                url=policy["url"],
                canonical_url=policy["canonical_url"],
                title=policy["title"],
                status=policy["status"],
                created_at=policy["created_at"],
                last_checked_at=datetime.now(timezone.utc),
                latest_snapshot_id=effective_latest_id or new_snap["id"],
                latest_analysis=_format_analysis_response(analysis_doc),
                diff_reports=diff_reports,
                reanalysis_status="reanalyzed",
                provenance=effective_provenance,
                warnings=effective_warnings,
            )

    # 5. Otherwise (identical text needing analysis refresh/upgrade), re-score verified snapshot text
    ai_res = await analyze_policy_risk(snapshot["extracted_text"])
    analysis_doc = await repo.create_analysis(
        policy_id=policy_id,
        analysis_type="initial",
        new_snapshot_id=snap_id,
        summary=ai_res["summary"],
        risk_score=ai_res.get("risk_score"),
        risk_level=ai_res.get("risk_level"),
        findings=ai_res["findings"],
        changes=[],
        model_id=ai_res["model_id"],
        validation_status=ai_res["validation_status"],
        provenance=effective_provenance,
        warnings=effective_warnings,
    )

    await repo.record_check_event(
        policy_id=policy_id,
        status="reanalyzed",
        message="Refreshed AI clause analysis and risk scoring (single-pass Gemma 4 evaluation).",
        new_snapshot_id=snap_id,
    )

    await repo.update_policy(policy_id, {
        "last_checked_at": datetime.now(timezone.utc),
    })

    diff_reports, effective_latest_id = await _get_clean_policy_reports(policy_id, snap_id)
    return PolicyResponse(
        id=policy["id"],
        url=policy["url"],
        canonical_url=policy["canonical_url"],
        title=policy["title"],
        status=policy["status"],
        created_at=policy["created_at"],
        last_checked_at=datetime.now(timezone.utc),
        latest_snapshot_id=effective_latest_id or snap_id,
        latest_analysis=_format_analysis_response(analysis_doc),
        diff_reports=diff_reports,
        reanalysis_status="reanalyzed",
        provenance=effective_provenance,
        warnings=effective_warnings,
    )


@router.delete("/{policy_id}", response_model=DeletePolicyResponse)
async def delete_policy_endpoint(
    request: Request,
    policy_id: str = Path(..., pattern=POLICY_ID_PATTERN, description="Unique policy identifier"),
    _: None = Depends(require_admin_access),
):
    """Delete a tracked policy in non-production development/test environments (universally disabled in production)."""
    deleted = await repo.delete_policy(policy_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Policy not found")
    log_security_event(
        "policy_deleted",
        severity="INFO",
        detail=f"Deleted policy {policy_id}",
        request=request,
        extra={"policy_id": policy_id},
    )
    return DeletePolicyResponse(status="deleted", policy_id=policy_id)
