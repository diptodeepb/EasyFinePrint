"""Pydantic schemas for request/response validation."""
from __future__ import annotations
from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator
from app.security.sanitizers import contains_null_byte, strip_control_chars


FindingCategory = Literal[
    "renewal",
    "cancellation",
    "data",
    "price_change",
    "disputes",
    "liability",
    "termination",
    "safety",
    "other",
]

SeverityLevel = Literal["low", "medium", "high", "uncertain"]
ValidationStatus = Literal["passed", "partial", "failed", "skipped"]
CheckStatus = Literal["unchanged", "changed", "reanalyzed", "extraction_failed", "analysis_failed"]


class FindingSchema(BaseModel):
    category: FindingCategory
    severity: SeverityLevel
    exact_excerpt: str = Field(..., min_length=10, description="Verbatim quote from the policy text")
    explanation: str
    why_it_might_matter: str
    uncertainty: Optional[str] = None


class DiffChangeSchema(BaseModel):
    change_id: str
    change_type: Literal["addition", "removal", "modification"]
    old_text: Optional[str] = None
    new_text: Optional[str] = None
    explanation: Optional[str] = None
    possible_implication: Optional[str] = None
    exact_excerpt: Optional[str] = None
    source_version: Optional[Literal["old", "new"]] = None
    uncertainty: Optional[str] = None
    significance: Optional[SeverityLevel] = "uncertain"


class PolicyAnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    url: str = Field(..., min_length=1, max_length=2048, description="Target public policy URL")
    raw_text: Optional[str] = Field(None, max_length=500_000, description="Directly pasted legal policy text for user-provided ingestion")
    title: Optional[str] = Field(None, max_length=200, description="Optional title for the policy document")

    @field_validator("url", "raw_text", "title")
    @classmethod
    def reject_null_bytes_and_sanitize(cls, v: Optional[str], info) -> Optional[str]:
        if v is None:
            return None
        if contains_null_byte(v):
            raise ValueError(f"Null bytes are prohibited in {info.field_name}.")
        if info.field_name in ("url", "title"):
            return strip_control_chars(v, allow_newlines=False)
        return strip_control_chars(v, allow_newlines=True)


class PolicySelfAnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    policy_type: Literal["terms", "privacy"] = Field("terms", description="Self-policy document type")


class AnalysisResponse(BaseModel):
    id: str
    policy_id: str
    analysis_type: Literal["initial", "change"]
    old_snapshot_id: Optional[str] = None
    new_snapshot_id: str
    summary: str
    risk_score: Optional[int] = Field(None, ge=0, le=100)
    risk_level: Optional[Literal["low", "moderate", "elevated", "high"]] = None
    findings: List[FindingSchema] = []
    changes: List[DiffChangeSchema] = []
    model_id: str
    created_at: datetime
    validation_status: ValidationStatus
    provenance: Optional[str] = Field("live", description="Data provenance: live, archive, user_pasted, or cached_fallback")
    warnings: List[str] = []


class DiffReportResponse(BaseModel):
    id: str
    report_number: int
    policy_id: str
    old_snapshot_id: Optional[str] = None
    new_snapshot_id: Optional[str] = None
    summary: str = ""
    changes: List[DiffChangeSchema] = []
    total_changes: int = 0
    additions: int = 0
    removals: int = 0
    modifications: int = 0
    model_id: str = "unknown"
    created_at: datetime
    validation_status: ValidationStatus = "skipped"
    provenance: Optional[str] = Field("live", description="Data provenance: live, archive, user_pasted, or cached_fallback")


class PolicyResponse(BaseModel):
    id: str
    url: str
    canonical_url: str
    title: str
    status: str
    created_at: datetime
    last_checked_at: Optional[datetime] = None
    latest_snapshot_id: Optional[str] = None
    latest_analysis: Optional[AnalysisResponse] = None
    diff_reports: List[DiffReportResponse] = []
    reanalysis_status: Optional[str] = None
    provenance: Optional[str] = Field("live", description="Data provenance: live, archive, user_pasted, or cached_fallback")
    warnings: List[str] = []


class SnapshotSummaryResponse(BaseModel):
    id: str
    policy_id: str
    version: int
    checked_at: datetime
    content_hash: str
    extractor: str
    extraction_status: str
    source_status_code: int
    title: Optional[str] = None
    provenance: Optional[str] = Field("live", description="Data provenance: live, archive, user_pasted, or cached_fallback")
    char_count: int = 0
    is_latest: bool = False


class SnapshotResponse(BaseModel):
    id: str
    policy_id: str
    checked_at: datetime
    content_hash: str
    extracted_text: Optional[str] = None
    extractor: str
    extraction_status: str
    source_status_code: int
    title: Optional[str] = None
    provenance: Optional[str] = Field("live", description="Data provenance: live, archive, user_pasted, or cached_fallback")
    warnings: List[str] = []


class CheckEventResponse(BaseModel):
    id: str
    policy_id: str
    checked_at: datetime
    status: CheckStatus
    message: Optional[str] = None
    old_snapshot_id: Optional[str] = None
    new_snapshot_id: Optional[str] = None


class CheckResponse(BaseModel):
    status: CheckStatus
    policy_id: str
    message: str
    old_snapshot_id: Optional[str] = None
    new_snapshot_id: Optional[str] = None
    diff_summary: Optional[dict] = None
    analysis: Optional[AnalysisResponse] = None


class SelfPolicyMetadataResponse(BaseModel):
    key: str
    title: str
    url: str
    canonical_url: str
    description: str
    text: str


class DeletePolicyResponse(BaseModel):
    status: Literal["deleted"]
    policy_id: str


class HealthResponse(BaseModel):
    status: Literal["healthy", "degraded"]
    service: str
    timestamp: str


class DiscoverySearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(..., min_length=2, max_length=120, description="Company or service name")

    @field_validator("query")
    @classmethod
    def validate_clean_query(cls, v: str) -> str:
        if contains_null_byte(v):
            raise ValueError("Null bytes are prohibited in query.")
        cleaned = strip_control_chars(v, allow_newlines=False).strip()
        if len(cleaned) < 2:
            raise ValueError("Please enter at least 2 characters for query.")
        return cleaned


class DiscoveryCandidate(BaseModel):
    title: str
    url: str
    snippet: Optional[str] = None
    source: str = "discovery"


class DiscoveryResponse(BaseModel):
    query: str
    candidates: List[DiscoveryCandidate]
    total: int = 0
    cached: bool = False
