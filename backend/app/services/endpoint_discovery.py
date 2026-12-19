"""Fast Site Legal Endpoint Discovery & Verification Service.

Implements a concurrent multi-source discovery pipeline before full policy analysis:
1. Sitemap & robots.txt inspection (authoritative site URL map).
2. Wayback CDX API lookup (passive historical 200-OK legal URLs).
3. Active inspect-element (DOM), JS LinkFinder regex extraction, and optional Katana CLI crawl.
"""
from __future__ import annotations
import asyncio
import logging
import os
import re
import shutil
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Set, Tuple
from urllib.parse import urljoin, urlparse
from bs4 import BeautifulSoup
import httpx

from app.services.extractor import canonical_locale_fetch_url, strip_geo_redirect_url
from app.services.normalizer import canonicalize_url
from app.services.url_guard import (
    URLValidationError,
    is_legal_directory_url,
    is_recognized_legal_endpoint,
    resolve_and_verify_hostname,
    validate_url,
)

logger = logging.getLogger("easyfineprint.endpoint_discovery")

_BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

_ASSET_EXT_RE = re.compile(
    r"\.(?:m?js|css|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|eot|map|mp4|mp3|webm|zip|gz|tar)$",
    re.IGNORECASE,
)

_NOISE_PATH_PARTS = (
    "/_next/static/",
    "/static/js/",
    "/static/css/",
    "/wp-json/",
    "/cdn-cgi/",
    "/assets/",
    "/.well-known/",
)

_LEGAL_FILTER_REGEX = (
    r".*(legal|terms|privacy|policy|policies|tos|tnc|eula|aup|agreement|cookie|license|disclaimer|dpa|gdpr|security).*"
)

_LINKFINDER_URL_RE = re.compile(
    r"""['"`]((?:https?://[^\s'"`<>\\]{4,300}|/[a-zA-Z0-9_./?&=%-]{2,200}))['"`]"""
)

_LOC_TAG_RE = re.compile(r"<loc>\s*([^<\s]+)\s*</loc>", re.IGNORECASE)
_SITEMAP_DIRECTIVE_RE = re.compile(r"(?im)^sitemap:\s*(\S+)")

_MAX_DISCOVERY_BYTES = 450_000


@dataclass
class SiteLegalDiscoveryResult:
    endpoints: List[Dict[str, str]] = field(default_factory=list)
    has_sitemap: bool = False
    cdx_has_exact_target: bool = False
    sources_checked: List[str] = field(default_factory=list)
    target_fetched: Optional[Tuple[str, str, int]] = None  # (html, final_url, status_code)
    target_http_status: Optional[int] = None


def _same_site_host(base_host: str, cand_host: str) -> bool:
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


def _is_noise_url(url_str: str) -> bool:
    try:
        p = urlparse(url_str)
    except Exception:
        return True
    path = (p.path or "").lower()
    if _ASSET_EXT_RE.search(path):
        return True
    if any(part in path for part in _NOISE_PATH_PARTS):
        return True
    return False


def _clean_discovered_url(raw_url: str) -> Optional[str]:
    try:
        p = validate_url(raw_url)
    except URLValidationError:
        return None
    if _is_noise_url(raw_url):
        return None
    clean = f"{p.scheme}://{p.netloc}{p.path}"
    if p.query and not any(utm in p.query.lower() for utm in ("utm_", "ref=", "source=")):
        clean = f"{clean}?{p.query}"
    return clean


def _endpoint_rank_key(item: Dict[str, str]) -> Tuple[int, int, str]:
    url_l = item.get("url", "").lower()
    is_dir = 1 if is_legal_directory_url(url_l) else 0
    if any(k in url_l for k in ("terms-of-service", "terms-of-use", "user-agreement", "/terms", "/tos")):
        cat_rank = 1
    elif "privacy" in url_l:
        cat_rank = 2
    elif "eula" in url_l or "acceptable" in url_l or "aup" in url_l:
        cat_rank = 3
    elif "cookie" in url_l:
        cat_rank = 4
    elif "legal" in url_l or "policies" in url_l or "policy" in url_l:
        cat_rank = 5
    else:
        cat_rank = 6
    return (is_dir, cat_rank, url_l)


async def _ssrf_safe_get(
    target_url: str,
    *,
    timeout_sec: float = 3.0,
    max_bytes: int = _MAX_DISCOVERY_BYTES,
    max_redirects: int = 4,
) -> Optional[Tuple[int, str, str, str]]:
    """SSRF-safe HTTP GET with hop-by-hop redirect verification and byte cap."""
    current_url = target_url
    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(timeout_sec, connect=2.5, read=timeout_sec),
            follow_redirects=False,
            verify=True,
        ) as client:
            for _ in range(max_redirects + 1):
                try:
                    parsed = validate_url(current_url)
                    resolve_and_verify_hostname(parsed.hostname)
                except URLValidationError:
                    return None

                async with client.stream("GET", current_url, headers=_BROWSER_HEADERS) as resp:
                    if resp.status_code in (301, 302, 303, 307, 308):
                        location = resp.headers.get("location")
                        if not location:
                            return None
                        current_url = urljoin(current_url, location)
                        continue

                    content_type = (resp.headers.get("content-type") or "").lower()
                    if resp.status_code != 200:
                        return resp.status_code, current_url, content_type, ""

                    chunks = []
                    total = 0
                    async for chunk in resp.aiter_bytes():
                        total += len(chunk)
                        chunks.append(chunk)
                        if total >= max_bytes:
                            break
                    text = b"".join(chunks)[:max_bytes].decode(resp.encoding or "utf-8", errors="replace")
                    return resp.status_code, current_url, content_type, text
    except Exception:
        return None
    return None


async def discover_from_sitemap(origin: str, base_host: str) -> Tuple[bool, List[Dict[str, str]]]:
    """Inspect robots.txt and sitemap XML files for recognized legal endpoints."""
    sitemap_urls: List[str] = []
    seen_sitemaps: Set[str] = set()

    def _add_sitemap(u: str) -> None:
        clean = u.strip()
        if clean and clean not in seen_sitemaps:
            try:
                p = validate_url(clean)
                if _same_site_host(base_host, p.hostname or ""):
                    seen_sitemaps.add(clean)
                    sitemap_urls.append(clean)
            except URLValidationError:
                pass

    robots_res = await _ssrf_safe_get(f"{origin}/robots.txt", timeout_sec=2.5, max_bytes=120_000)
    if robots_res and robots_res[0] == 200 and robots_res[3]:
        for sm in _SITEMAP_DIRECTIVE_RE.findall(robots_res[3]):
            _add_sitemap(urljoin(origin, sm))

    _add_sitemap(f"{origin}/sitemap.xml")
    _add_sitemap(f"{origin}/sitemap_index.xml")

    has_sitemap = False
    found_endpoints: List[Dict[str, str]] = []
    seen_endpoints: Set[str] = set()
    child_sitemaps: List[str] = []

    async def _fetch_sitemap_locs(sm_url: str) -> Tuple[bool, List[str], bool]:
        res = await _ssrf_safe_get(sm_url, timeout_sec=3.0, max_bytes=700_000)
        if not res or res[0] != 200 or not res[3]:
            return False, [], False
        body = res[3]
        if "<urlset" not in body.lower() and "<sitemapindex" not in body.lower() and "<loc>" not in body.lower():
            return False, [], False
        is_index = "<sitemapindex" in body.lower()
        locs = _LOC_TAG_RE.findall(body)
        return True, locs, is_index

    initial_results = await asyncio.gather(*[_fetch_sitemap_locs(u) for u in sitemap_urls[:4]], return_exceptions=True)
    for r in initial_results:
        if isinstance(r, Exception) or not r[0]:
            continue
        has_sitemap = True
        _, locs, is_index = r
        for loc in locs:
            if is_index or loc.lower().endswith((".xml", ".xml.gz")):
                if loc not in seen_sitemaps and not loc.lower().endswith(".gz"):
                    seen_sitemaps.add(loc)
                    child_sitemaps.append(loc)
            else:
                clean = _clean_discovered_url(loc)
                if not clean:
                    continue
                try:
                    p = urlparse(clean)
                except Exception:
                    continue
                if not _same_site_host(base_host, p.hostname or ""):
                    continue
                ok_legal, _ = is_recognized_legal_endpoint(clean)
                if ok_legal and clean not in seen_endpoints:
                    seen_endpoints.add(clean)
                    found_endpoints.append({"url": clean, "source": "sitemap"})

    if child_sitemaps:
        # Prioritize child sitemaps likely to contain legal/marketing pages
        def _sm_prio(u: str) -> int:
            ul = u.lower()
            if any(k in ul for k in ("legal", "policy", "policies", "terms", "privacy")):
                return 0
            if any(k in ul for k in ("page", "main", "en", "site", "misc")):
                return 1
            return 2

        prioritized_children = sorted(child_sitemaps, key=_sm_prio)[:3]
        child_results = await asyncio.gather(*[_fetch_sitemap_locs(u) for u in prioritized_children], return_exceptions=True)
        for r in child_results:
            if isinstance(r, Exception) or not r[0]:
                continue
            for loc in r[1]:
                clean = _clean_discovered_url(loc)
                if not clean:
                    continue
                p = urlparse(clean)
                if not _same_site_host(base_host, p.hostname or ""):
                    continue
                ok_legal, _ = is_recognized_legal_endpoint(clean)
                if ok_legal and clean not in seen_endpoints:
                    seen_endpoints.add(clean)
                    found_endpoints.append({"url": clean, "source": "sitemap"})

    return has_sitemap, found_endpoints


async def discover_from_wayback_cdx(target_url: str, base_host: str) -> Tuple[bool, List[Dict[str, str]]]:
    """Query Internet Archive Wayback CDX API for historical 200-OK legal endpoints on the host."""
    try:
        validate_url("https://web.archive.org/cdx/search/cdx")
        resolve_and_verify_hostname("web.archive.org")
    except URLValidationError:
        return False, []

    host_no_www = base_host.lower().lstrip(".")
    if host_no_www.startswith("www."):
        host_no_www = host_no_www[4:]
    if not host_no_www:
        return False, []

    canon_target = canonicalize_url(target_url)
    cdx_has_exact = False
    found: List[Dict[str, str]] = []
    seen: Set[str] = set()

    params = [
        ("url", f"{host_no_www}/*"),
        ("output", "json"),
        ("fl", "original"),
        ("filter", "statuscode:200"),
        ("filter", f"original:{_LEGAL_FILTER_REGEX}"),
        ("collapse", "urlkey"),
        ("limit", "150"),
    ]

    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(3.5, connect=2.5, read=3.5),
            follow_redirects=False,
            verify=True,
        ) as client:
            resp = await client.get(
                "https://web.archive.org/cdx/search/cdx",
                params=params,
                headers={"User-Agent": _BROWSER_HEADERS["User-Agent"]},
            )
            if resp.status_code != 200:
                return False, []
            rows = resp.json()
            if not isinstance(rows, list) or len(rows) <= 1:
                return False, []

            for row in rows[1:]:
                if not isinstance(row, list) or not row:
                    continue
                raw_orig = str(row[0] or "").strip()
                clean = _clean_discovered_url(raw_orig)
                if not clean:
                    continue
                p = urlparse(clean)
                if not _same_site_host(base_host, p.hostname or ""):
                    continue
                ok_legal, _ = is_recognized_legal_endpoint(clean)
                if not ok_legal:
                    continue
                if canonicalize_url(clean) == canon_target:
                    cdx_has_exact = True
                if clean not in seen:
                    seen.add(clean)
                    found.append({"url": clean, "source": "wayback_cdx"})
    except Exception as exc:
        logger.debug("Wayback CDX lookup failed for %s: %s", base_host, exc)

    return cdx_has_exact, found


async def _run_katana_if_available(origin: str, base_host: str) -> List[Dict[str, str]]:
    """Run Katana headless/JS crawler if installed on the host."""
    katana_bin = shutil.which("katana")
    if not katana_bin:
        return []

    clean_env = {
        "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
        "HOME": os.environ.get("HOME", "/tmp"),
        "LANG": "C.UTF-8",
    }
    found: List[Dict[str, str]] = []
    seen: Set[str] = set()
    try:
        proc = await asyncio.create_subprocess_exec(
            katana_bin,
            "-u", origin,
            "-jc",
            "-headless",
            "-d", "2",
            "-silent",
            "-timeout", "4",
            "-ef", "css,png,jpg,jpeg,gif,svg,webp,ico,woff,woff2,ttf,map",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
            env=clean_env,
        )
        try:
            stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=5.5)
        except asyncio.TimeoutError:
            proc.kill()
            return []

        for line in (stdout or b"").decode("utf-8", errors="ignore").splitlines():
            clean = _clean_discovered_url(line.strip())
            if not clean or clean in seen:
                continue
            p = urlparse(clean)
            if not _same_site_host(base_host, p.hostname or ""):
                continue
            ok_legal, _ = is_recognized_legal_endpoint(clean)
            if ok_legal:
                seen.add(clean)
                found.append({"url": clean, "source": "katana"})
    except Exception as exc:
        logger.debug("Katana execution skipped for %s: %s", origin, exc)

    return found


def _extract_dom_and_inline_js_links(
    html: str,
    page_url: str,
    base_host: str,
) -> Tuple[List[Dict[str, str]], List[str]]:
    """
    Inspect HTML DOM (<a>, <link>) and inline <script> blocks (LinkFinder regex)
    for legal endpoints and script bundle URLs.
    """
    discovered: List[Dict[str, str]] = []
    seen: Set[str] = set()
    script_srcs: List[str] = []

    if not html:
        return discovered, script_srcs

    soup = BeautifulSoup(html[:_MAX_DISCOVERY_BYTES], "html.parser")

    # 1. Inspect DOM anchor & link elements
    for tag in soup.find_all(["a", "link"], href=True):
        href = (tag.get("href") or "").strip()
        if not href or href.startswith(("#", "javascript:", "mailto:", "tel:")):
            continue
        full = urljoin(page_url, href)
        clean = _clean_discovered_url(full)
        if not clean or clean in seen:
            continue
        p = urlparse(clean)
        ok_legal, _ = is_recognized_legal_endpoint(clean)
        if not ok_legal:
            continue

        same_site = _same_site_host(base_host, p.hostname or "")
        anchor_text = (tag.get_text(separator=" ", strip=True) or "").lower()
        explicit_policy_link = any(
            kw in anchor_text for kw in ("terms", "privacy", "legal", "user agreement", "cookie policy")
        )
        # Allow same-site legal endpoints or explicit outbound legal policy links (e.g. chatgpt.com -> openai.com/policies/...)
        if same_site or (tag.name == "a" and explicit_policy_link):
            seen.add(clean)
            discovered.append({"url": clean, "source": "dom_inspect"})

    # 2. Extract inline script routes (LinkFinder-style) & collect same-site JS bundle URLs
    for sc in soup.find_all("script"):
        src = (sc.get("src") or "").strip()
        if src:
            full_src = urljoin(page_url, src)
            try:
                ps = validate_url(full_src)
                if _same_site_host(base_host, ps.hostname or "") and not any(
                    skip in full_src.lower() for skip in ("gtag", "analytics", "sentry", "intercom", "segment")
                ):
                    script_srcs.append(full_src)
            except URLValidationError:
                pass
            continue

        inline_txt = sc.get_text() or ""
        if len(inline_txt) < 20:
            continue
        for match in _LINKFINDER_URL_RE.findall(inline_txt[:200_000]):
            if not re.search(_LEGAL_FILTER_REGEX, match, re.IGNORECASE):
                continue
            cand_full = urljoin(page_url, match)
            clean = _clean_discovered_url(cand_full)
            if not clean or clean in seen:
                continue
            p = urlparse(clean)
            if not _same_site_host(base_host, p.hostname or ""):
                continue
            ok_legal, _ = is_recognized_legal_endpoint(clean)
            if ok_legal:
                seen.add(clean)
                discovered.append({"url": clean, "source": "js_linkfinder"})

    return discovered, script_srcs


async def discover_from_active_crawl(
    target_url: str,
    origin: str,
    base_host: str,
) -> Tuple[List[Dict[str, str]], Optional[Tuple[str, str, int]], bool, Optional[int]]:
    """
    Active inspection pipeline:
    1. Fetch target_url and homepage concurrently (reusing target_url HTML if HTTP 200).
    2. Run Katana (-jc -headless) if installed.
    3. Inspect DOM elements + inline JS + up to 4 JS bundles via LinkFinder regex.
    """
    fetch_target_task = _ssrf_safe_get(canonical_locale_fetch_url(target_url), timeout_sec=3.0)
    same_as_origin = target_url.rstrip("/").lower() == origin.rstrip("/").lower()
    fetch_home_task = (
        asyncio.sleep(0, result=None) if same_as_origin else _ssrf_safe_get(origin, timeout_sec=3.0)
    )
    katana_task = _run_katana_if_available(origin, base_host)

    target_res, home_res, katana_links = await asyncio.gather(
        fetch_target_task,
        fetch_home_task,
        katana_task,
        return_exceptions=True,
    )

    target_fetched: Optional[Tuple[str, str, int]] = None
    target_http_status: Optional[int] = None
    discovered: List[Dict[str, str]] = []
    seen: Set[str] = set()
    script_urls: List[str] = []

    if isinstance(katana_links, list):
        for item in katana_links:
            if item["url"] not in seen:
                seen.add(item["url"])
                discovered.append(item)

    if not isinstance(target_res, Exception) and target_res:
        t_status, t_final, t_ct, t_html = target_res
        target_http_status = t_status
        if t_status == 200 and t_html:
            target_fetched = (t_html, strip_geo_redirect_url(target_url, t_final), t_status)
            links, scripts = _extract_dom_and_inline_js_links(t_html, t_final, base_host)
            for item in links:
                if item["url"] not in seen:
                    seen.add(item["url"])
                    discovered.append(item)
            script_urls.extend(scripts)

    if not isinstance(home_res, Exception) and home_res:
        h_status, h_final, _, h_html = home_res
        if h_status == 200 and h_html:
            links, scripts = _extract_dom_and_inline_js_links(h_html, h_final, base_host)
            for item in links:
                if item["url"] not in seen:
                    seen.add(item["url"])
                    discovered.append(item)
            script_urls.extend(scripts)

    # Scan up to 4 external JS bundles for LinkFinder legal routes if few endpoints found so far
    if script_urls and len(discovered) < 4:
        def _js_prio(u: str) -> int:
            ul = u.lower()
            if any(k in ul for k in ("legal", "footer", "nav", "routes", "layout", "app", "main")):
                return 0
            return 1

        unique_scripts = sorted(set(script_urls), key=_js_prio)[:4]
        js_results = await asyncio.gather(
            *[_ssrf_safe_get(su, timeout_sec=2.5, max_bytes=250_000) for su in unique_scripts],
            return_exceptions=True,
        )
        for jr in js_results:
            if isinstance(jr, Exception) or not jr or jr[0] != 200 or not jr[3]:
                continue
            for match in _LINKFINDER_URL_RE.findall(jr[3]):
                if not re.search(_LEGAL_FILTER_REGEX, match, re.IGNORECASE):
                    continue
                cand_full = urljoin(origin, match)
                clean = _clean_discovered_url(cand_full)
                if not clean or clean in seen:
                    continue
                p = urlparse(clean)
                if not _same_site_host(base_host, p.hostname or ""):
                    continue
                ok_legal, _ = is_recognized_legal_endpoint(clean)
                if ok_legal:
                    seen.add(clean)
                    discovered.append({"url": clean, "source": "js_linkfinder"})

    used_katana = isinstance(katana_links, list) and len(katana_links) > 0
    return discovered, target_fetched, used_katana, target_http_status


def is_nested_under_directory(candidate_url: str, directory_url: str) -> bool:
    """Return True if candidate_url lives strictly inside directory_url's path tree."""
    try:
        cp = urlparse(candidate_url)
        dp = urlparse(directory_url)
    except Exception:
        return False
    if not _same_site_host(dp.hostname or "", cp.hostname or ""):
        return False
    c_path = (cp.path or "/").rstrip("/").lower()
    d_path = (dp.path or "/").rstrip("/").lower()
    if not d_path or d_path == "/":
        return c_path != "" and c_path != "/"
    return c_path.startswith(d_path + "/")


async def discover_site_legal_endpoints(target_url: str) -> SiteLegalDiscoveryResult:
    """
    Immediately run Sitemap, Wayback CDX, and Active Inspect-Element / JS / Katana discovery
    in parallel for target_url's host. Skips network calls immediately if hostname cannot resolve.
    """
    result = SiteLegalDiscoveryResult()
    try:
        parsed = validate_url(target_url)
        resolve_and_verify_hostname(parsed.hostname)
    except URLValidationError:
        return result

    origin = f"{parsed.scheme}://{parsed.netloc}"
    base_host = (parsed.hostname or "").lower().rstrip(".")

    sitemap_task = discover_from_sitemap(origin, base_host)
    cdx_task = discover_from_wayback_cdx(target_url, base_host)
    active_task = discover_from_active_crawl(target_url, origin, base_host)

    sitemap_res, cdx_res, active_res = await asyncio.gather(
        sitemap_task,
        cdx_task,
        active_task,
        return_exceptions=True,
    )

    merged: List[Dict[str, str]] = []
    seen_canon: Set[str] = set()

    def _add_items(items: List[Dict[str, str]]) -> None:
        for item in items:
            c = canonicalize_url(item["url"])
            if c and c not in seen_canon:
                seen_canon.add(c)
                merged.append(item)

    if not isinstance(sitemap_res, Exception) and sitemap_res:
        result.has_sitemap = sitemap_res[0]
        result.sources_checked.append("sitemap")
        _add_items(sitemap_res[1])

    if not isinstance(cdx_res, Exception) and cdx_res:
        result.cdx_has_exact_target = cdx_res[0]
        result.sources_checked.append("wayback_cdx")
        _add_items(cdx_res[1])

    if not isinstance(active_res, Exception) and active_res:
        active_items, target_fetched, used_katana, target_http_status = active_res
        result.target_fetched = target_fetched
        result.target_http_status = target_http_status
        result.sources_checked.extend(["dom_inspect", "js_linkfinder"])
        if used_katana:
            result.sources_checked.append("katana")
        _add_items(active_items)

    result.endpoints = sorted(merged, key=_endpoint_rank_key)
    return result
