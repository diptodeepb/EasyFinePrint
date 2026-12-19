"""Official EasyFinePrint Terms of Use and Privacy Policy Documents.

Provides authoritative text for in-app viewing, automated self-analysis, and API access,
loaded directly from docs/TERMS_OF_USE.md and docs/PRIVACY_POLICY.md as the single source of truth.
"""
from __future__ import annotations
from pathlib import Path
from typing import Dict, Any, Optional


def _load_doc_file(filename: str) -> str:
    """Read authoritative legal document text directly from docs/."""
    candidates = [
        Path(__file__).resolve().parents[3] / "docs" / filename,
        Path(__file__).resolve().parents[2] / "docs" / filename,
        Path.cwd() / "docs" / filename,
        Path.cwd().parent / "docs" / filename,
    ]
    for candidate in candidates:
        if candidate.is_file():
            content = candidate.read_text(encoding="utf-8").strip()
            if content:
                return content
    raise FileNotFoundError(
        f"Authoritative legal document 'docs/{filename}' could not be located."
    )


def get_terms_text() -> str:
    """Return the current Terms of Use text directly from docs/TERMS_OF_USE.md."""
    return _load_doc_file("TERMS_OF_USE.md")


def get_privacy_text() -> str:
    """Return the current Privacy Policy text directly from docs/PRIVACY_POLICY.md."""
    return _load_doc_file("PRIVACY_POLICY.md")


EASYFINEPRINT_TERMS_TEXT = get_terms_text()
EASYFINEPRINT_PRIVACY_TEXT = get_privacy_text()


from app.config import settings
import re
from urllib.parse import urlparse


_RE_EFP_VERCEL_HOST = re.compile(r"^easyfineprint(?:-[a-z0-9-]+)*\.vercel\.app$")


def get_base_url() -> str:
    """Return the base URL of the active environment (easyfineprint.vercel.app or localhost:5173)."""
    return settings.get_frontend_base_url()


def get_self_policy_dict(key: str) -> Dict[str, Any]:
    """Build authoritative self-policy dictionary with environment-independent canonical paths (/terms, /privacy)."""
    if key == "privacy":
        return {
            "key": "privacy",
            "title": "EasyFinePrint Privacy Policy",
            "url": "/privacy",
            "canonical_url": "/privacy",
            "alias_urls": [
                "/privacy",
                "privacy",
                "https://easyfineprint.vercel.app/privacy",
                "http://localhost:5173/privacy",
                "http://127.0.0.1:5173/privacy",
                "http://[::1]:5173/privacy",
                "easyfineprint://privacy",
                "easyfineprint:privacy",
            ],
            "description": "Privacy commitments, telemetry redaction, and security boundaries.",
            "text": get_privacy_text(),
        }
    return {
        "key": "terms",
        "title": "EasyFinePrint Terms of Use",
        "url": "/terms",
        "canonical_url": "/terms",
        "alias_urls": [
            "/terms",
            "terms",
            "https://easyfineprint.vercel.app/terms",
            "http://localhost:5173/terms",
            "http://127.0.0.1:5173/terms",
            "http://[::1]:5173/terms",
            "easyfineprint://terms",
            "easyfineprint:terms",
        ],
        "description": "Terms of Use governing open-source usage, legal disclaimers, and platform integrity.",
        "text": get_terms_text(),
    }


class _SelfPoliciesAccessor(dict):
    """Dynamically resolves SELF_POLICIES with environment base URL (localhost vs easyfineprint.vercel.app)."""
    def __getitem__(self, key: str) -> Dict[str, Any]:
        if key in ("terms", "privacy"):
            return get_self_policy_dict(key)
        raise KeyError(key)

    def values(self):
        return [get_self_policy_dict("terms"), get_self_policy_dict("privacy")]

    def items(self):
        return [("terms", get_self_policy_dict("terms")), ("privacy", get_self_policy_dict("privacy"))]

    def keys(self):
        return ["terms", "privacy"]

    def __contains__(self, key: object) -> bool:
        return key in ("terms", "privacy")

    def __len__(self) -> int:
        return 2


SELF_POLICIES = _SelfPoliciesAccessor()


def get_self_policy(key_or_url: str) -> Optional[Dict[str, Any]]:
    """Retrieve self-policy definition dynamically for current env (localhost vs deployed vercel.app)."""
    clean = (key_or_url or "").strip().lower()
    if not clean:
        return None

    if clean in ("terms", "privacy"):
        return get_self_policy_dict(clean)

    # Parse path and domain to match localhost, vercel.app, or relative paths
    parsed = urlparse(clean)
    path = parsed.path.rstrip("/") if parsed.path else clean.rstrip("/")
    netloc = parsed.netloc.lower()

    is_terms = (
        path in ("/terms", "terms", "/terms-of-use", "terms-of-use", "/tos", "tos")
        or "terms" in clean
        or "tos" in clean
    )
    is_privacy = (
        path in ("/privacy", "privacy", "/privacy-policy", "privacy-policy")
        or "privacy" in clean
    )

    if not is_terms and not is_privacy:
        return None

    target_key = "terms" if is_terms else "privacy"

    # Relative path, scheme, or empty domain
    if not netloc:
        return get_self_policy_dict(target_key)

    # Domain match: strictly allow configured base origin host, localhost, 127.0.0.1, ::1, or configured ALLOWED_ORIGIN_REGEX
    hostname = (parsed.hostname or "").lower().rstrip(".")
    base_host = (urlparse(get_base_url()).hostname or "").lower().rstrip(".")
    origin_with_scheme = f"{parsed.scheme.lower()}://{hostname}" if parsed.scheme else f"https://{hostname}"
    matches_allowed_regex = False
    if settings.allowed_origin_regex:
        try:
            matches_allowed_regex = bool(re.match(settings.allowed_origin_regex, origin_with_scheme))
        except re.error:
            matches_allowed_regex = False
    if (
        (base_host and hostname == base_host)
        or hostname in ("localhost", "127.0.0.1", "::1", "easyfineprint.vercel.app")
        or bool(_RE_EFP_VERCEL_HOST.match(hostname))
        or matches_allowed_regex
    ):
        return get_self_policy_dict(target_key)

    return None
