"""SSRF Protection and URL Validation Service.

Enforces strict URL format checks, DNS resolution validation (IPv4 & IPv6),
private/loopback/cloud-metadata/tunneling blocking, and hop-by-hop redirect inspection.
"""
from __future__ import annotations
import ipaddress
import logging
import re
import socket
from urllib.parse import urlparse, unquote, ParseResult
from typing import Tuple, List, Set, Optional

logger = logging.getLogger("easyfineprint.url_guard")

# Specific cloud metadata endpoints & domains to explicitly block
BLOCKED_HOSTNAMES = {
    "metadata.google.internal",
    "metadata.internal",
    "metadata.azure.internal",
    "instance-data",
    "localhost",
    "localhost.localdomain",
    "0.0.0.0",
    "::",
}

BLOCKED_SUFFIXES = (
    ".internal",
    ".local",
    ".localhost",
    ".home.arpa",
)

CARRIER_GRADE_NAT = ipaddress.ip_network("100.64.0.0/10")
ALLOWED_PORTS = {80, 443}
_RE_CTRL_OR_NULL = re.compile(r"[\x00-\x1f\x7f]")


class URLValidationError(Exception):
    """Raised when a URL fails security or format validation."""
    pass


def is_ip_allowed(ip_str: str) -> Tuple[bool, str]:
    """
    Check if an IP address string is safe to connect to (public, non-internal, non-cloud-metadata).
    Returns (is_allowed, reason_if_blocked).
    """
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return False, f"Invalid IP address format: {ip_str}"

    # Cloud metadata checks (IPv4 & IPv6)
    if str(ip) == "169.254.169.254":
        return False, f"Cloud metadata IP blocked ({ip_str})"
    if isinstance(ip, ipaddress.IPv6Address) and str(ip).startswith("fd00:ec2::"):
        return False, f"Cloud metadata IPv6 blocked ({ip_str})"

    if ip.is_loopback:
        return False, f"Loopback address blocked ({ip_str})"
    if ip.is_link_local:
        return False, f"Link-local address blocked ({ip_str})"
    if ip.is_private:
        return False, f"Private network address blocked ({ip_str})"
    if ip.is_multicast:
        return False, f"Multicast address blocked ({ip_str})"
    if ip.is_reserved:
        return False, f"Reserved address blocked ({ip_str})"
    if ip.is_unspecified:
        return False, f"Unspecified address blocked ({ip_str})"

    # IPv4 specific checks
    if isinstance(ip, ipaddress.IPv4Address):
        if ip in CARRIER_GRADE_NAT:
            return False, f"Carrier-grade NAT address blocked ({ip_str})"

    # IPv6 specific checks (mapped, site-local, 6to4, Teredo tunneling bypasses)
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.is_site_local:
            return False, f"IPv6 site-local address blocked ({ip_str})"
        if ip.ipv4_mapped:
            return is_ip_allowed(str(ip.ipv4_mapped))
        if ip.sixtofour:
            return is_ip_allowed(str(ip.sixtofour))
        if ip.teredo:
            server_ip, client_ip = ip.teredo
            ok_srv, reason_srv = is_ip_allowed(str(server_ip))
            if not ok_srv:
                return False, reason_srv
            return is_ip_allowed(str(client_ip))

    if not ip.is_global:
        return False, f"Non-globally-reachable address blocked ({ip_str})"

    return True, "OK"


def validate_url(url_str: str) -> ParseResult:
    """
    Perform structural and literal-IP validation on URL.
    Returns parsed URL on success, raises URLValidationError on violation.
    """
    if not url_str or not isinstance(url_str, str):
        raise URLValidationError("URL cannot be empty")

    if _RE_CTRL_OR_NULL.search(url_str):
        raise URLValidationError("URL contains prohibited control characters.")

    url_str = url_str.strip()
    if len(url_str) > 2048:
        raise URLValidationError("URL exceeds maximum permitted length of 2048 characters.")

    if any(ch.isspace() for ch in url_str):
        raise URLValidationError("URL must not contain whitespace.")

    try:
        parsed = urlparse(url_str)
    except Exception as exc:
        raise URLValidationError(f"Malformed URL: {exc}")

    # Scheme check: ONLY http or https
    if parsed.scheme.lower() not in ("http", "https"):
        raise URLValidationError(f"Invalid scheme '{parsed.scheme}'. Only http and https are permitted.")

    # Reject credentials (user:pass@host)
    if parsed.username or parsed.password:
        raise URLValidationError("Embedded credentials in URL are prohibited.")

    raw_hostname = parsed.hostname
    if not raw_hostname:
        raise URLValidationError("Missing hostname in URL.")

    hostname = raw_hostname.lower().rstrip(".")
    if not hostname:
        raise URLValidationError("Missing hostname in URL.")

    # Check hostname against blacklisted names and suffixes
    if hostname in BLOCKED_HOSTNAMES or hostname.endswith(BLOCKED_SUFFIXES):
        raise URLValidationError(f"Access to hostname '{hostname}' is blocked.")

    # Port check
    port = parsed.port
    if port is not None and port not in ALLOWED_PORTS:
        raise URLValidationError(f"Non-standard port '{port}' is prohibited.")

    # Literal IP check (defends even when caller only performs structural validation)
    try:
        ipaddress.ip_address(hostname)
        allowed, reason = is_ip_allowed(hostname)
        if not allowed:
            raise URLValidationError(f"Target IP {hostname} is forbidden: {reason}")
    except ValueError:
        pass

    return parsed


def resolve_and_verify_hostname(hostname: str) -> List[str]:
    """
    Resolve DNS for both IPv4 and IPv6 and verify that none of the resolved IPs are internal.
    Returns list of verified IP addresses. Raises URLValidationError if resolution fails or any IP is blocked.
    """
    if not hostname:
        raise URLValidationError("Missing hostname.")

    clean_host = hostname.strip().lower().rstrip(".")
    if not clean_host:
        raise URLValidationError("Missing hostname.")

    if clean_host in BLOCKED_HOSTNAMES or clean_host.endswith(BLOCKED_SUFFIXES):
        raise URLValidationError(f"Access to hostname '{clean_host}' is blocked.")

    # If hostname is already a literal IP address
    try:
        ipaddress.ip_address(clean_host)
        allowed, reason = is_ip_allowed(clean_host)
        if not allowed:
            raise URLValidationError(f"Target IP {clean_host} is forbidden: {reason}")
        return [clean_host]
    except ValueError:
        pass  # Hostname is a domain name

    try:
        addr_info = socket.getaddrinfo(clean_host, None, socket.AF_UNSPEC, socket.SOCK_STREAM)
    except (OSError, UnicodeError) as exc:
        if not isinstance(exc, socket.gaierror):
            logger.warning("DNS resolution failed for '%s': %s", clean_host, exc)
        raise URLValidationError(
            f"Unable to resolve domain '{clean_host}'. Please check that the URL is spelled correctly and the website is publicly reachable."
        ) from exc

    resolved_ips: List[str] = []
    for entry in addr_info:
        sockaddr = entry[4]
        ip_str = sockaddr[0]
        if ip_str not in resolved_ips:
            resolved_ips.append(ip_str)

    if not resolved_ips:
        raise URLValidationError(f"No IP addresses resolved for hostname {clean_host}")

    for ip_str in resolved_ips:
        allowed, reason = is_ip_allowed(ip_str)
        if not allowed:
            raise URLValidationError(f"Resolved IP {ip_str} for host {clean_host} is forbidden: {reason}")

    return resolved_ips


# ---------------------------------------------------------------------------
# Legal Document Endpoint & Content Recognition
# ---------------------------------------------------------------------------

LEGAL_URL_REJECTION_MESSAGE = (
    "This URL does not point to a recognized legal document. "
    "Please submit a valid legal document URL."
)

NON_LEGAL_CONTENT_REJECTION_MESSAGE = (
    "The provided URL did not return a recognizable legal agreement or policy document. "
    "Please send a direct URL to an official legal document."
)

_STRIP_DOC_EXTENSIONS_RE = re.compile(
    r"\.(?:html?|xhtml|php|aspx?|jsp|md|markdown|txt|pdf|rst|adoc|xml|json)$",
    re.IGNORECASE,
)

_LOCALE_SEGMENT_RE = re.compile(r"^[a-z]{2}(?:-[a-z]{2,4})?$", re.IGNORECASE)

_LEGAL_PATH_TOKENS: Set[str] = {
    "legal", "legals", "legalities",
    "terms", "tos", "tou", "tnc", "tncs", "eula", "aup", "msa", "sla", "dpa",
    "privacy", "privacies",
    "policy", "policies",
    "agreement", "agreements",
    "license", "licenses", "licence", "licences", "licensing", "copying",
    "disclaimer", "disclaimers",
    "gdpr", "ccpa", "cpra", "hipaa", "coppa", "ferpa", "dpf",
    "dmca", "copyright", "trademark", "trademarks",
    "imprint", "impressum",
    "subprocessor", "subprocessors",
    "arbitration", "compliance", "disclosure", "disclosures",
    "security",
    # Common international legal endpoint tokens
    "datenschutz", "agb", "nutzungsbedingungen",
    "confidentialite", "cgu", "cgv",
    "terminos", "privacidad",
    "termini", "informativa",
    "termos", "privacidade",
}

_LEGAL_COMPOUND_WORDS: Set[str] = {
    "termsofservice", "termsofuse", "termsandconditions", "termsconditions",
    "privacypolicy", "privacynotice", "privacystatement", "privacyguidelines",
    "cookiepolicy", "cookienotice", "cookieconsent",
    "useragreement", "serviceagreement", "servicesagreement",
    "subscriberagreement", "customeragreement", "licenseagreement",
    "enduseragreement", "enduserlicenseagreement",
    "acceptableuse", "acceptableusepolicy",
    "sitepolicy", "datapolicy", "dataprivacy", "dataprotection", "dataprocessing",
    "legalnotice", "legalnotices", "legalterms", "legalinfo", "legalinformation",
    "codeofconduct", "communityguidelines", "communitystandards",
    "conditionsofuse", "conditionsofsale",
    "yourprivacychoices", "privacychoices",
    "trustcenter", "refundpolicy", "cancellationpolicy",
    "mentionslegales", "avisolegal",
}

_COOKIE_QUALIFIER_TOKENS: Set[str] = {
    "policy", "policies", "notice", "notices", "statement",
    "preferences", "settings", "consent", "legal", "privacy",
    "terms", "use", "banner", "declaration", "info",
}

_LEGAL_SUBDOMAIN_PREFIXES: Set[str] = {
    "legal", "policies", "policy", "privacy", "terms", "tos", "trust",
}

_LEGAL_DIRECTORY_SEGMENTS: Set[str] = {
    "legal", "legals", "policies", "policy", "site-policy", "site-policies",
    "legal-notices", "legal-info", "legal-information", "legal-terms",
    "trust", "trust-center", "compliance", "governance",
}

_NON_LEGAL_ROUTE_PREFIXES: Set[str] = {
    "r", "wiki", "watch", "shorts", "playlist", "issues", "pull", "pulls", "commit", "commits", "search", ".well-known",
}

_BLOG_OR_EDITORIAL_DIRS: Set[str] = {
    "blog", "blogs", "news", "article", "articles", "post", "posts",
    "story", "stories", "tag", "tags", "category", "categories", "press", "podcast", "videos",
}
_NUMERIC_ID_OR_YEAR_RE = re.compile(r"^(?:\d{4,}|(?:19|20)\d{2})$")

_KNOWN_DIRECTORY_NORM_URLS: Optional[Set[str]] = None


def _normalize_known_url_key(url_str: str) -> str:
    """Normalize URL preserving query string (without www., trailing slash, or fragment)."""
    clean = (url_str or "").strip()
    if not clean:
        return ""
    if clean.startswith("/"):
        return re.sub(r"/+", "/", clean).rstrip("/").lower() or "/"
    if not clean.startswith(("http://", "https://")):
        clean = f"https://{clean}"
    try:
        parsed = urlparse(clean)
        host = (parsed.hostname or "").lower().rstrip(".")
        if host.startswith("www."):
            host = host[4:]
        path = re.sub(r"/+", "/", parsed.path or "/").rstrip("/").lower() or "/"
        query = (parsed.query or "").strip()
        return f"{host}{path}?{query}" if query else f"{host}{path}"
    except Exception:
        return clean.lower().rstrip("/")


def is_known_directory_url(url_str: str) -> bool:
    """Return True if the URL matches a curated entry in KNOWN_DIRECTORY."""
    global _KNOWN_DIRECTORY_NORM_URLS
    if _KNOWN_DIRECTORY_NORM_URLS is None:
        from app.services.known_directory import KNOWN_DIRECTORY

        keys: Set[str] = set()
        for entries in KNOWN_DIRECTORY.values():
            for item in entries:
                u = item.get("url")
                if u:
                    keys.add(_normalize_known_url_key(u))
        _KNOWN_DIRECTORY_NORM_URLS = keys

    norm_key = _normalize_known_url_key(url_str)
    if norm_key in _KNOWN_DIRECTORY_NORM_URLS:
        return True
    # Also check without query string only if the stored known URL had no query string
    if "?" in norm_key:
        base_key = norm_key.split("?", 1)[0]
        if base_key in _KNOWN_DIRECTORY_NORM_URLS:
            return True
    return False


def _segment_has_legal_signal(segment: str) -> bool:
    """Return True if a single URL path segment represents a recognized legal endpoint, dir, or file."""
    decoded = unquote(segment).strip().lower()
    if not decoded:
        return False

    stem = _STRIP_DOC_EXTENSIONS_RE.sub("", decoded)
    if not stem:
        return False

    compact = re.sub(r"[^a-z0-9]", "", stem)
    if compact in _LEGAL_COMPOUND_WORDS:
        return True

    # Split on separators (-, _, ., +, space, :)
    tokens = [t for t in re.split(r"[-_.\s:+]+", stem) if t]
    if not tokens:
        return False

    token_set = set(tokens)
    if token_set & _LEGAL_PATH_TOKENS:
        return True

    # Multi-word legal phrases inside a single path segment
    if ("acceptable" in token_set and "use" in token_set):
        return True
    if ("code" in token_set and "conduct" in token_set):
        return True
    if ("community" in token_set and bool(token_set & {"guidelines", "standards", "rules"})):
        return True
    if ("data" in token_set and bool(token_set & {"protection", "privacy", "processing", "policy"})):
        return True
    if ("conditions" in token_set and bool(token_set & {"use", "sale", "service"})):
        return True
    if ("cookie" in token_set or "cookies" in token_set):
        if len(tokens) == 1 or bool(token_set & _COOKIE_QUALIFIER_TOKENS):
            return True

    return False


def is_recognized_legal_endpoint(url_str: str) -> Tuple[bool, str]:
    """
    Verify that a URL targets a defined or recognized legal endpoint (e.g., /legal, /terms,
    /privacy, nested directory paths, legal repository/sourcetree files, or dedicated legal subdomains).
    Returns (is_valid, reason_if_rejected).
    """
    if not url_str or not isinstance(url_str, str):
        return False, LEGAL_URL_REJECTION_MESSAGE

    clean = url_str.strip()
    if not clean:
        return False, LEGAL_URL_REJECTION_MESSAGE

    # 1. Self-policy shortcuts and curated directory matches
    if clean.rstrip("/").lower() in ("/terms", "/privacy"):
        return True, "OK"

    if is_known_directory_url(clean):
        return True, "OK"

    try:
        parsed = urlparse(clean if clean.startswith("/") or "://" in clean else f"https://{clean}")
    except Exception:
        return False, LEGAL_URL_REJECTION_MESSAGE

    hostname = (parsed.hostname or "").lower().rstrip(".")
    raw_path = parsed.path or ""
    segments = [s for s in raw_path.split("/") if s]

    # 2. Check for non-legal social/wiki/issue route prefixes unless nested under legal dir
    if segments:
        first_seg = unquote(segments[0]).lower()
        if first_seg in _NON_LEGAL_ROUTE_PREFIXES:
            # Allow Wikimedia Policy: namespace (e.g. /wiki/Policy:Privacy_policy)
            if not (first_seg == "wiki" and len(segments) >= 2 and unquote(segments[1]).lower().startswith("policy:")):
                return False, LEGAL_URL_REJECTION_MESSAGE

        # GitHub/GitLab issue/PR/commit URLs are never legal documents
        lower_segs = [unquote(s).lower() for s in segments]
        if any(s in ("issues", "pull", "pulls", "commit", "commits", "discussions", "actions") for s in lower_segs):
            return False, LEGAL_URL_REJECTION_MESSAGE

    # 3. Check path segments for recognized legal endpoint / directory / sourcetree file
    decoded_segs = [unquote(s).strip().lower() for s in segments]
    legal_dir_indices = [
        idx for idx, s in enumerate(decoded_segs)
        if _STRIP_DOC_EXTENSIONS_RE.sub("", s) in _LEGAL_DIRECTORY_SEGMENTS
        or _STRIP_DOC_EXTENSIONS_RE.sub("", s) in {"terms", "privacy", "legal", "policies", "policy", "blob", "tree", "docs"}
    ]
    has_legal_dir_parent = any(idx < len(decoded_segs) - 1 for idx in legal_dir_indices)

    if not has_legal_dir_parent and len(decoded_segs) >= 1:
        # Reject numeric post IDs / year-dated URLs (e.g. /27738009/the-brave-new-world-of-privacy...)
        if any(_NUMERIC_ID_OR_YEAR_RE.match(s) for s in decoded_segs[:-1]):
            return False, LEGAL_URL_REJECTION_MESSAGE
        if any(s in _BLOG_OR_EDITORIAL_DIRS for s in decoded_segs[:-1]):
            return False, LEGAL_URL_REJECTION_MESSAGE
        # Reject long editorial/article title slugs (>= 6 words) at root/non-legal paths
        leaf_stem = _STRIP_DOC_EXTENSIONS_RE.sub("", decoded_segs[-1])
        leaf_tokens = [t for t in re.split(r"[-_.\s:+]+", leaf_stem) if t]
        if len(leaf_tokens) >= 6:
            return False, LEGAL_URL_REJECTION_MESSAGE

    if any(_segment_has_legal_signal(seg) for seg in segments):
        return True, "OK"

    # 4. Dedicated legal subdomains (e.g. policies.google.com/, legal.company.com/en/)
    if hostname:
        host_labels = [lbl for lbl in hostname.split(".") if lbl and lbl != "www"]
        if len(host_labels) >= 3 and host_labels[0] in _LEGAL_SUBDOMAIN_PREFIXES:
            if not segments or all(_LOCALE_SEGMENT_RE.match(s) for s in segments):
                return True, "OK"

    return False, LEGAL_URL_REJECTION_MESSAGE


def is_legal_directory_url(url_str: str) -> bool:
    """
    Return True when a URL appears to reference a legal directory, hub, or sourcetree folder
    rather than a single leaf agreement file (e.g. /legal, /policies/, /tree/main/legal, policies.example.com/).
    """
    if not url_str:
        return False
    try:
        parsed = urlparse(url_str if url_str.startswith("/") or "://" in url_str else f"https://{url_str}")
    except Exception:
        return False

    hostname = (parsed.hostname or "").lower().rstrip(".")
    segments = [unquote(s).strip().lower() for s in (parsed.path or "").split("/") if s]

    # Repository sourcetree directory URL (e.g., GitHub/GitLab /tree/...)
    if "tree" in segments and "blob" not in segments:
        return True

    if not segments:
        host_labels = [lbl for lbl in hostname.split(".") if lbl and lbl != "www"]
        return len(host_labels) >= 3 and host_labels[0] in _LEGAL_SUBDOMAIN_PREFIXES

    last_seg = _STRIP_DOC_EXTENSIONS_RE.sub("", segments[-1])
    if last_seg in _LEGAL_DIRECTORY_SEGMENTS:
        return True

    # Legal subdomain with only a locale path (e.g. https://policies.example.com/en/)
    host_labels = [lbl for lbl in hostname.split(".") if lbl and lbl != "www"]
    if len(host_labels) >= 3 and host_labels[0] in _LEGAL_SUBDOMAIN_PREFIXES:
        if all(_LOCALE_SEGMENT_RE.match(s) for s in segments):
            return True

    return False


_WAF_CHALLENGE_PATTERNS = (
    "just a moment",
    "enable javascript and cookies to continue",
    "checking your browser before accessing",
    "attention required! | cloudflare",
    "verify you are human",
    "access denied | cloudflare",
    "ddos protection by",
)


def is_waf_or_bot_challenge(text: str, title: str = "") -> bool:
    """Return True if extracted text appears to be an anti-bot/WAF interstitial challenge."""
    combined = f"{title or ''}\n{text or ''}".lower()
    if len((text or "").strip()) > 2500:
        return False
    return any(pat in combined for pat in _WAF_CHALLENGE_PATTERNS)


_STRONG_LEGAL_INDICATORS = (
    "terms of service",
    "terms of use",
    "terms and conditions",
    "privacy policy",
    "privacy notice",
    "privacy statement",
    "user agreement",
    "license agreement",
    "end user license",
    "acceptable use",
    "cookie policy",
    "governing law",
    "jurisdiction",
    "arbitration",
    "arbitrations",
    "class action",
    "limitation of liability",
    "indemnify",
    "indemnification",
    "warranties",
    "disclaimer",
    "intellectual property",
    "personal information",
    "personal data",
    "third-party",
    "third parties",
    "opt-out",
    "opt out",
    "confidentiality",
    "confidential",
    "gdpr",
    "ccpa",
    "effective date",
    "disputes",
    "dispute",
    "liable",
    "damages",
    "binding",
    "termination",
    "forfeit",
    "waive",
    "waiver",
    "severability",
    "force majeure",
    "copyright",
    "trademark",
    "patent",
    "royalty-free",
    "non-exclusive",
    "non-transferable",
    "subscription",
    "subscriptions",
    "automatic renewal",
    "automatically renew",
    "cancel",
    "cancellation",
    "refund",
    "prohibited",
    "obligations",
    "electronic record",
    "telemetry",
    "geolocation",
    "profile data",
    "small claims",
    "apache license",
    "eula",
)

_SECONDARY_LEGAL_WORDS = (
    "agreement",
    "terms",
    "privacy",
    "policy",
    "license",
    "rights",
    "consent",
    "rules",
    "legal",
    "notice",
    "data",
    "retention",
    "promotional partners",
    "analytics",
)


def is_likely_legal_document_text(text: str, title: str = "") -> bool:
    """
    Verify that extracted document text actually represents a legal agreement or policy
    rather than a soft-404, login gate, directory stub, or unrelated non-legal page.
    """
    clean_text = (text or "").strip()
    if len(clean_text) < 100:
        return False

    combined = f"{title or ''}\n{clean_text[:25000]}".lower()

    strong_hits = sum(1 for kw in _STRONG_LEGAL_INDICATORS if kw in combined)
    secondary_hits = sum(1 for kw in _SECONDARY_LEGAL_WORDS if re.search(rf"\b{re.escape(kw)}\b", combined))

    if strong_hits >= 2:
        return True
    if strong_hits >= 1 and secondary_hits >= 2:
        return True
    if secondary_hits >= 4:
        return True
    return False
