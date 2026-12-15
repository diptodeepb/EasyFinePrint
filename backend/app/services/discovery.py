"""Company Legal Policy Discovery Service.

Discovers official Terms of Service, Privacy Policy, and User Agreement URLs for
companies and web services using a combination of an expansive authoritative directory
and multi-tier dynamic discovery (DOM crawling, canonical legal path probing,
and search engine fallback). Enforces strict multi-hop SSRF validation.
"""
from __future__ import annotations
import logging
import re
from collections import OrderedDict
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional, Tuple
from urllib.parse import urljoin, urlparse
from bs4 import BeautifulSoup
import httpx
from app.services.url_guard import (
    validate_url,
    resolve_and_verify_hostname,
    is_recognized_legal_endpoint,
    is_legal_directory_url,
    URLValidationError,
)
from app.services.normalizer import canonicalize_url
from app.services.endpoint_discovery import discover_site_legal_endpoints
from app.services.known_directory import KNOWN_DIRECTORY, DIRECTORY_ALIASES, search_known_directory

logger = logging.getLogger("easyfineprint.discovery")

# Bounded TTL in-memory query cache: normalized_query -> (candidates, timestamp)
MAX_CACHE_ENTRIES = 500
CACHE_TTL_SECONDS = 900
_query_cache: OrderedDict[str, tuple[List[Dict[str, Any]], datetime]] = OrderedDict()

# Configurable upper limit for auto-discovered candidate legal resources per company
MAX_DISCOVERY_CANDIDATES = 15
MAX_DISCOVERY_BYTES = 600_000


async def _safe_discovery_get(
    target_url: str,
    timeout_sec: float = 4.5,
    max_bytes: int = MAX_DISCOVERY_BYTES,
    max_redirects: int = 4,
) -> Optional[Tuple[int, str, str, str]]:
    """
    SSRF-safe HTTP GET for discovery with manual hop-by-hop redirect validation
    and streaming byte cap. Returns (status_code, final_url, content_type, body_text) or None.
    """
    current_url = target_url
    async with httpx.AsyncClient(timeout=timeout_sec, follow_redirects=False, verify=True) as client:
        for _ in range(max_redirects + 1):
            try:
                parsed = validate_url(current_url)
                resolve_and_verify_hostname(parsed.hostname)
            except URLValidationError:
                return None

            async with client.stream("GET", current_url, headers=BROWSER_HEADERS) as resp:
                if resp.status_code in (301, 302, 303, 307, 308):
                    location = resp.headers.get("location")
                    if not location:
                        return None
                    current_url = urljoin(current_url, location)
                    continue

                content_type = resp.headers.get("content-type", "").lower()
                if resp.status_code != 200:
                    return resp.status_code, current_url, content_type, ""

                chunks = []
                total_bytes = 0
                async for chunk in resp.aiter_bytes():
                    total_bytes += len(chunk)
                    chunks.append(chunk)
                    if total_bytes >= max_bytes:
                        break
                body_text = b"".join(chunks)[:max_bytes].decode(resp.encoding or "utf-8", errors="replace")
                return resp.status_code, current_url, content_type, body_text
    return None

# Common canonical legal endpoint paths probed during dynamic inspection
CANONICAL_LEGAL_PATHS = [
    ("/terms", "Terms of Service"),
    ("/privacy", "Privacy Policy"),
    ("/terms-of-service", "Terms of Service"),
    ("/privacy-policy", "Privacy Policy"),
    ("/terms-of-use", "Terms of Use"),
    ("/user-agreement", "User Agreement"),
    ("/legal", "Legal Notices & Terms"),
    ("/legal/terms", "Terms of Service"),
    ("/legal/privacy", "Privacy Policy"),
    ("/legal/terms-of-service", "Terms of Service"),
    ("/legal/privacy-policy", "Privacy Policy"),
    ("/legal/user-agreement", "User Agreement"),
    ("/acceptable-use", "Acceptable Use Policy"),
    ("/cookies", "Cookie Policy"),
    ("/security", "Security & Trust Policy"),
]

# Standard request headers mimicking modern desktop browser
BROWSER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}


def _normalize_title(raw_title: str, default_title: str = "Legal Document") -> str:
    """Format and clean raw anchor text or heading into a professional legal document title."""
    clean = re.sub(r"\s+", " ", raw_title).strip()
    if not clean or len(clean) < 3 or len(clean) > 80:
        return default_title
    # Filter out junk titles like "Click here", "More info"
    lower = clean.lower()
    if lower in ("here", "click here", "link", "learn more", "more", "read more"):
        return default_title
    return clean.title() if clean.islower() else clean


def _prioritize_policies(candidates: List[Dict[str, str]]) -> List[Dict[str, str]]:
    """
    Sort candidate policies logically:
    1. Core Terms of Service / Terms of Use / User Agreement
    2. Privacy Policy / Privacy Statement / Privacy Notice
    3. Cookie Policy
    4. Acceptable Use Policy
    5. Developer / API Terms
    6. Security & Trust Policy
    7. Other policies
    """
    def _rank(item: Dict[str, str]) -> int:
        title = item.get("title", "").lower()
        url = item.get("url", "").lower()
        combined = f"{title} {url}"

        # 1. Core Terms of Service / User Agreement
        if any(kw in combined for kw in ("terms of service", "terms of use", "user agreement", "conditions of use", "service agreement", "terms and conditions")):
            return 1
        # 2. Privacy Policy / Statement
        if "privacy" in combined:
            return 2
        # 3. Cookie Policy
        if "cookie" in combined:
            return 3
        # 4. Acceptable Use
        if "acceptable" in combined or "aup" in combined:
            return 4
        # 5. Developer / API terms or generic terms
        if "developer" in combined or "api" in combined or "terms" in combined or "tos" in combined:
            return 5
        # 6. Security & Trust
        if "security" in combined:
            return 6
        return 7

    return sorted(candidates, key=_rank)


async def crawl_homepage_for_policy_links(base_url: str) -> List[Dict[str, str]]:
    """
    Safely probes a company homepage and extracts candidate Terms, Privacy, and User Agreement links.
    Enforces strict SSRF validation before attempting connection.
    """
    try:
        parsed = validate_url(base_url)
        resolve_and_verify_hostname(parsed.hostname)
    except URLValidationError as exc:
        logger.debug("Discovery URL validation rejected %s: %s", base_url, exc)
        return []

    candidates: List[Dict[str, str]] = []
    seen_urls: set[str] = set()

    try:
        fetched = await _safe_discovery_get(base_url, timeout_sec=4.5, max_bytes=MAX_DISCOVERY_BYTES)
        if not fetched:
            return []
        status_code, final_url, _, html_text = fetched
        if status_code != 200 or not html_text:
            return []

        soup = BeautifulSoup(html_text[:MAX_DISCOVERY_BYTES], "html.parser")
        target_keywords = [
            "terms", "privacy", "legal", "tos", "policy", "policies",
            "agreement", "disclaimer", "condition", "acceptable use",
            "cookie", "cookies", "security", "dpa", "data protection", "eula"
        ]

        # Collect candidate anchor tags prioritizing footers and navs
        all_links = []
        for container in soup.find_all(["footer", "nav", "div", "section"]):
            all_links.extend(container.find_all("a", href=True))
        if not all_links:
            all_links = soup.find_all("a", href=True)

        for a in all_links:
            href = a["href"].strip()
            if not href or href.startswith(("#", "javascript:", "mailto:", "tel:")):
                continue

            text = a.get_text(separator=" ", strip=True)
            combined = f"{text} {href}".lower()

            if any(kw in combined for kw in target_keywords):
                full_url = urljoin(final_url, href)
                # Strip URL fragments and tracking queries
                parsed_full = urlparse(full_url)
                clean_full_url = f"{parsed_full.scheme}://{parsed_full.netloc}{parsed_full.path}"
                if parsed_full.query and not any(utm in parsed_full.query for utm in ("utm_", "ref", "source")):
                    clean_full_url = f"{clean_full_url}?{parsed_full.query}"

                if clean_full_url.startswith(("http://", "https://")) and clean_full_url not in seen_urls:
                    ok_legal, _ = is_recognized_legal_endpoint(clean_full_url)
                    if not ok_legal:
                        continue
                    # Validate full URL against SSRF
                    try:
                        p_target = validate_url(clean_full_url)
                        resolve_and_verify_hostname(p_target.hostname)
                    except URLValidationError:
                        continue

                    seen_urls.add(clean_full_url)
                    clean_title = _normalize_title(text, default_title="Legal Resource")
                    snippet = f"Discovered directly on official website ({parsed.hostname})"
                    candidates.append({
                        "title": clean_title,
                        "url": clean_full_url,
                        "snippet": snippet,
                        "source": "discovery",
                    })

                    if len(candidates) >= MAX_DISCOVERY_CANDIDATES:
                        break

    except Exception as exc:
        logger.debug("Crawl discovery exception for %s: %s", base_url, exc)

    return candidates


async def probe_canonical_endpoints(base_url: str, seen_urls: set[str]) -> List[Dict[str, str]]:
    """
    Directly probes standard canonical policy endpoints on the target host (e.g. /terms, /privacy).
    Useful for modern client-rendered single page applications (SPAs) where footers aren't in static HTML.
    """
    discovered: List[Dict[str, str]] = []
    try:
        parsed = validate_url(base_url)
        resolve_and_verify_hostname(parsed.hostname)
    except URLValidationError:
        return []

    host_root = f"{parsed.scheme}://{parsed.netloc}"

    try:
        for path, default_title in CANONICAL_LEGAL_PATHS:
            target_url = urljoin(host_root, path)
            if target_url in seen_urls:
                continue

            try:
                fetched = await _safe_discovery_get(target_url, timeout_sec=3.0, max_bytes=100_000)
                if not fetched:
                    continue
                status_code, final_url, content_type, body_text = fetched
                # Successful response containing HTML and legal terms
                if status_code == 200 and "text/html" in content_type:
                    text_sample = body_text[:10000].lower()
                    # Verify the page actually contains policy text rather than a soft-404 homepage
                    if any(kw in text_sample for kw in ("terms", "privacy", "agreement", "conditions", "policy", "governs")):
                        if final_url not in seen_urls:
                            seen_urls.add(final_url)
                            discovered.append({
                                "title": f"{parsed.netloc.replace('www.', '').capitalize()} {default_title}",
                                "url": final_url,
                                "snippet": f"Verified official legal endpoint on {parsed.hostname}",
                                "source": "auto_probe",
                            })
            except Exception:
                continue

            if len(discovered) >= 6:
                break
    except Exception as exc:
        logger.debug("Canonical probing error for %s: %s", base_url, exc)

    return discovered


async def search_engine_fallback(query: str, seen_urls: set[str]) -> List[Dict[str, str]]:
    """
    Fallback web search using privacy-preserving HTML search engine endpoints
    to find official policy pages when direct domain resolution misses.
    """
    discovered: List[Dict[str, str]] = []
    clean_q = re.sub(r"[^a-zA-Z0-9\s\.\-]", "", query).strip()
    if not clean_q:
        return []

    search_urls = [
        f"https://html.duckduckgo.com/html/?q={clean_q}+terms+of+service+privacy+policy",
    ]

    try:
        for s_url in search_urls:
            fetched = await _safe_discovery_get(s_url, timeout_sec=4.0, max_bytes=400_000)
            if not fetched:
                continue
            status_code, _, _, body_text = fetched
            if status_code != 200 or not body_text:
                continue

            soup = BeautifulSoup(body_text[:400000], "html.parser")
            # DuckDuckGo HTML results use .result__url or a.result__snippet
            for a in soup.find_all("a", href=True):
                href = a["href"]
                # Handle DDG redirect wrappers
                if "uddg=" in href:
                    import urllib.parse
                    match = re.search(r"uddg=([^&]+)", href)
                    if match:
                        href = urllib.parse.unquote(match.group(1))

                if not href.startswith(("http://", "https://")):
                    continue

                combined = f"{a.get_text()} {href}".lower()
                if any(kw in combined for kw in ("terms", "privacy", "tos", "policy", "legal")):
                    try:
                        p_target = validate_url(href)
                        resolve_and_verify_hostname(p_target.hostname)
                    except URLValidationError:
                        continue

                    # Avoid search engines, ads, or aggregators
                    if any(agg in p_target.netloc for agg in ("duckduckgo.com", "google.com", "bing.com", "yahoo.com", "youtube.com")):
                        continue

                    ok_legal, _ = is_recognized_legal_endpoint(href)
                    if not ok_legal:
                        continue

                    if href not in seen_urls:
                        seen_urls.add(href)
                        title_text = _normalize_title(a.get_text(), default_title="Official Legal Policy")
                        discovered.append({
                            "title": title_text,
                            "url": href,
                            "snippet": f"Discovered via search for {clean_q} ({p_target.hostname})",
                            "source": "search_discovery",
                        })

                    if len(discovered) >= 4:
                        break

            if discovered:
                break
    except Exception as exc:
        logger.debug("Search engine fallback exception for query '%s': %s", query, exc)

    return discovered


def _derive_discovery_title(url: str) -> str:
    """Build a readable legal document title from a discovered endpoint URL."""
    try:
        p = urlparse(url)
        host = (p.hostname or "").lower().replace("www.", "")
        parts = [pt for pt in host.split(".") if pt]
        brand = parts[-2].capitalize() if len(parts) >= 2 else (parts[0].capitalize() if parts else "")
        path_l = (p.path or "").lower()
        if "privacy" in path_l:
            doc_type = "Privacy Policy"
        elif "cookie" in path_l:
            doc_type = "Cookie Policy"
        elif "acceptable" in path_l or "aup" in path_l:
            doc_type = "Acceptable Use Policy"
        elif "eula" in path_l:
            doc_type = "End User License Agreement"
        elif "user-agreement" in path_l or "user_agreement" in path_l:
            doc_type = "User Agreement"
        elif "terms" in path_l or "tos" in path_l:
            doc_type = "Terms of Service"
        elif "legal" in path_l:
            doc_type = "Legal Notices & Terms"
        elif "license" in path_l or "licence" in path_l:
            doc_type = "License Agreement"
        else:
            doc_type = "Legal Policy"
        return f"{brand} {doc_type}".strip()[:200]
    except Exception:
        return "Legal Policy"


def _first_resolvable_probe_url(probe_urls: List[str]) -> Optional[str]:
    """Return the first URL in probe_urls whose hostname resolves cleanly via public DNS."""
    for u in probe_urls:
        try:
            p = validate_url(u)
            resolve_and_verify_hostname(p.hostname)
            return u
        except URLValidationError:
            continue
    return None


async def discover_policy_urls(query: str, max_candidates: int = MAX_DISCOVERY_CANDIDATES) -> Dict[str, Any]:
    """
    Discover candidate official Terms of Service, Privacy Policy, and User Agreement URLs for a company.
    1. Checks in-memory cache.
    2. Searches the authoritative known directory (covering 438+ major companies with 869+ verified documents).
    3. If unknown or insufficient candidates found: dynamically auto-finds policies via:
       - Multi-TLD domain guessing & homepage DOM crawling.
       - Parallel Sitemap, Wayback CDX, DOM inspect, JS LinkFinder & Katana discovery.
       - Direct canonical legal path probing (/terms, /privacy).
       - Live search engine fallback.
    4. Prioritizes, deduplicates, and restricts the results up to max_candidates.
    """
    clean_q = query.strip().lower()
    if not clean_q:
        return {"candidates": [], "cached": False, "total": 0}

    # 1. Check bounded TTL in-memory cache
    now = datetime.now(timezone.utc)
    if clean_q in _query_cache:
        cached_candidates, cached_at = _query_cache[clean_q]
        if (now - cached_at).total_seconds() < CACHE_TTL_SECONDS:
            _query_cache.move_to_end(clean_q)
            return {
                "candidates": cached_candidates[:max_candidates],
                "cached": True,
                "total": len(cached_candidates),
            }
        del _query_cache[clean_q]

    candidates: List[Dict[str, str]] = []
    seen_urls: set[str] = set()
    seen_canons: set[str] = set()

    def _add_candidate(item: Dict[str, str]) -> None:
        u = item.get("url", "")
        if not u or u in seen_urls:
            return
        cu = canonicalize_url(u)
        if cu and cu in seen_canons:
            return
        seen_urls.add(u)
        if cu:
            seen_canons.add(cu)
        candidates.append(item)

    # 2. Check authoritative known directory
    known_results = search_known_directory(clean_q)
    for item in known_results:
        _add_candidate(item)

    # 3. Dynamic Auto-Find if not found in directory or fewer than 2 candidates
    if len(candidates) < 2:
        probe_urls: List[str] = []

        # Determine target base URLs
        if clean_q.startswith(("http://", "https://")):
            probe_urls.append(clean_q)
        elif "." in clean_q and " " not in clean_q:
            probe_urls.extend([f"https://{clean_q}", f"https://www.{clean_q}"])
        else:
            clean_domain = re.sub(r"[^a-z0-9\-]", "", clean_q)
            if clean_domain:
                # Probe likely web domains across popular top-level domains
                tlds = ["com", "io", "ai", "app", "org", "co", "dev", "net", "so"]
                for tld in tlds:
                    probe_urls.append(f"https://{clean_domain}.{tld}")
                probe_urls.insert(0, f"https://www.{clean_domain}.com")

        # Step 3A: Direct homepage DOM crawl
        responsive_base_url: Optional[str] = None
        for target in probe_urls:
            discovered = await crawl_homepage_for_policy_links(target)
            if discovered:
                responsive_base_url = target
                for d in discovered:
                    _add_candidate(d)
            if len(candidates) >= 4:
                break

        # Step 3B: Full Sitemap + Wayback CDX + Inspect-Element/JS/Katana discovery on the go
        site_target = responsive_base_url or _first_resolvable_probe_url(probe_urls)
        if site_target and len(candidates) < 2:
            site_disc = await discover_site_legal_endpoints(site_target)
            source_labels = {
                "sitemap": "Discovered via site sitemap",
                "wayback_cdx": "Verified via Wayback CDX archive",
                "dom_inspect": "Extracted via DOM inspection",
                "js_linkfinder": "Extracted via JS LinkFinder",
                "katana": "Discovered via Katana crawl",
            }
            for ep in site_disc.endpoints:
                ep_url = ep["url"]
                ok_legal, _ = is_recognized_legal_endpoint(ep_url)
                if not ok_legal:
                    continue
                src = ep.get("source", "discovery")
                host_label = urlparse(ep_url).hostname or urlparse(site_target).hostname or ""
                _add_candidate({
                    "title": _derive_discovery_title(ep_url),
                    "url": ep_url,
                    "snippet": f"{source_labels.get(src, 'Discovered legal endpoint')} ({host_label})",
                    "source": src,
                })

        # Step 3C: Canonical legal endpoint probing if still sparse
        if responsive_base_url and len(candidates) < 2:
            canonical_discovered = await probe_canonical_endpoints(responsive_base_url, seen_urls)
            for d in canonical_discovered:
                _add_candidate(d)

        # Step 3D: Search engine fallback if candidates are still sparse
        if len(candidates) < 2:
            search_discovered = await search_engine_fallback(clean_q, seen_urls)
            for d in search_discovered:
                _add_candidate(d)

    # Prioritize and order policies (Terms -> Privacy -> Cookies / Other)
    ordered_candidates = _prioritize_policies(candidates)
    restricted_candidates = ordered_candidates[:max_candidates]

    # Cache result with bounded LRU size eviction (prevents OOM DoS)
    while len(_query_cache) >= MAX_CACHE_ENTRIES:
        _query_cache.popitem(last=False)
    _query_cache[clean_q] = (restricted_candidates, datetime.now(timezone.utc))

    return {
        "candidates": restricted_candidates,
        "cached": False,
        "total": len(restricted_candidates),
    }


def _same_site_host(base_host: str, cand_host: str) -> bool:
    """Return True if candidate host is the same host or a subdomain sharing the same root domain."""
    b = (base_host or "").lower().rstrip(".")
    c = (cand_host or "").lower().rstrip(".")
    if b.startswith("www."):
        b = b[4:]
    if c.startswith("www."):
        c = c[4:]
    if not b or not c:
        return False
    if b == c:
        return True
    b_parts = b.split(".")
    c_parts = c.split(".")
    if len(b_parts) >= 2 and len(c_parts) >= 2:
        return b_parts[-2:] == c_parts[-2:]
    return False


def extract_nested_legal_links(html: str, base_url: str, max_links: int = 12) -> List[Dict[str, str]]:
    """
    Extract and rank recognized legal document links nested inside a directory/hub/sourcetree page.
    Restricts links to the same site/domain and enforces structural SSRF & legal-endpoint checks.
    """
    if not html or not base_url:
        return []

    try:
        base_parsed = urlparse(base_url)
    except Exception:
        return []

    base_host = (base_parsed.hostname or "").lower().rstrip(".")
    base_path = (base_parsed.path or "/").rstrip("/").lower()
    base_norm = base_url.rstrip("/").lower()

    # For repository /tree/ URLs (e.g. /owner/repo/tree/main/legal), also match /owner/repo/blob/main/legal
    tree_blob_prefix = ""
    if "/tree/" in base_path:
        tree_blob_prefix = base_path.replace("/tree/", "/blob/", 1)

    soup = BeautifulSoup(html[:MAX_DISCOVERY_BYTES], "html.parser")
    raw_candidates: List[Tuple[int, Dict[str, str]]] = []
    seen: set[str] = set()

    for a in soup.find_all("a", href=True):
        href = (a.get("href") or "").strip()
        if not href or href.startswith(("#", "javascript:", "mailto:", "tel:")):
            continue

        full_url = urljoin(base_url, href)
        try:
            p = validate_url(full_url)
        except URLValidationError:
            continue

        cand_host = (p.hostname or "").lower().rstrip(".")
        if not _same_site_host(base_host, cand_host):
            continue

        clean_full_url = f"{p.scheme}://{p.netloc}{p.path}"
        if p.query and not any(utm in p.query.lower() for utm in ("utm_", "ref=", "source=")):
            clean_full_url = f"{clean_full_url}?{p.query}"

        if clean_full_url.rstrip("/").lower() == base_norm or clean_full_url in seen:
            continue

        ok_legal, _ = is_recognized_legal_endpoint(clean_full_url)
        if not ok_legal:
            continue

        seen.add(clean_full_url)
        cand_path = (p.path or "/").rstrip("/").lower()
        text = _normalize_title(a.get_text(separator=" ", strip=True), default_title="Legal Document")

        # Prioritize links nested inside the directory/sourcetree and leaf docs over directories
        priority_bonus = 0
        if base_path and base_path != "/" and (
            cand_path.startswith(base_path + "/")
            or (tree_blob_prefix and cand_path.startswith(tree_blob_prefix + "/"))
        ):
            priority_bonus -= 20
        if not is_legal_directory_url(clean_full_url):
            priority_bonus -= 10
        if "/blob/" in cand_path:
            priority_bonus -= 5

        raw_candidates.append((priority_bonus, {"title": text, "url": clean_full_url}))

    if not raw_candidates:
        return []

    # Sort first by standard policy ranking (Terms -> Privacy -> Cookies -> Other), then directory/leaf affinity
    policy_ranked = _prioritize_policies([item for _, item in raw_candidates])
    bonus_by_url = {item["url"]: bonus for bonus, item in raw_candidates}
    policy_order = {item["url"]: idx for idx, item in enumerate(policy_ranked)}

    sorted_items = sorted(
        [item for _, item in raw_candidates],
        key=lambda it: (bonus_by_url.get(it["url"], 0), policy_order.get(it["url"], 999)),
    )
    return sorted_items[:max_links]


def generate_canonical_nested_urls(base_url: str) -> List[str]:
    """
    Generate likely canonical nested legal document URLs inside a legal directory or domain
    (e.g., https://example.com/legal -> /legal/terms, /legal/privacy, /legal/terms-of-service, ...).
    """
    try:
        parsed = validate_url(base_url)
    except URLValidationError:
        return []

    origin = f"{parsed.scheme}://{parsed.netloc}"
    dir_path = (parsed.path or "").rstrip("/")
    base_norm = base_url.rstrip("/").lower()

    sub_slugs = (
        "/terms",
        "/terms-of-service",
        "/terms-of-use",
        "/privacy",
        "/privacy-policy",
        "/user-agreement",
        "/eula",
        "/cookies",
    )

    candidates: List[str] = []
    seen: set[str] = set()

    def _add(u: str) -> None:
        key = u.rstrip("/").lower()
        if key != base_norm and key not in seen:
            seen.add(key)
            candidates.append(u)

    # 1. Nested subpaths under the directory (skip /tree/ repos since GitHub uses /blob/)
    if dir_path and "/tree/" not in dir_path.lower():
        for slug in sub_slugs:
            _add(f"{origin}{dir_path}{slug}")

    # 2. Root canonical fallbacks if URL is a top-level legal dir or legal subdomain root
    if dir_path.lower() in ("", "/legal", "/policies", "/policy", "/site-policy") or is_legal_directory_url(base_url):
        for slug in ("/terms", "/privacy", "/terms-of-service", "/privacy-policy"):
            _add(f"{origin}{slug}")

    return candidates
