"""Unit & Integration Tests for Sitemap, Wayback CDX, Inspect-Element/JS LinkFinder, and Katana Endpoint Discovery."""
from __future__ import annotations
from unittest.mock import AsyncMock, MagicMock, patch
import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.services import endpoint_discovery as ed
from app.services.endpoint_discovery import (
    SiteLegalDiscoveryResult,
    discover_from_active_crawl,
    discover_from_sitemap,
    discover_from_wayback_cdx,
    discover_site_legal_endpoints,
    is_nested_under_directory,
)


@pytest.mark.asyncio
async def test_discover_from_sitemap_and_robots_index(monkeypatch):
    """Verify robots.txt Sitemap directives and <sitemapindex> child sitemaps extract only legal endpoints."""
    robots_txt = "User-agent: *\nSitemap: https://example.com/sitemap_index.xml\n"
    index_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <sitemap><loc>https://example.com/sitemap-legal.xml</loc></sitemap>
      <sitemap><loc>https://example.com/sitemap-blog.xml</loc></sitemap>
    </sitemapindex>"""
    legal_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://example.com/pricing</loc></url>
      <url><loc>https://example.com/legal/terms-of-service</loc></url>
      <url><loc>https://example.com/legal/privacy-policy</loc></url>
      <url><loc>https://example.com/assets/app.js</loc></url>
    </urlset>"""

    async def mock_get(url, **kwargs):
        if url.endswith("/robots.txt"):
            return (200, url, "text/plain", robots_txt)
        if url.endswith("/sitemap_index.xml"):
            return (200, url, "application/xml", index_xml)
        if url.endswith("/sitemap-legal.xml"):
            return (200, url, "application/xml", legal_xml)
        return None

    monkeypatch.setattr(ed, "_ssrf_safe_get", mock_get)
    has_sm, endpoints = await discover_from_sitemap("https://example.com", "example.com")

    assert has_sm is True
    urls = [e["url"] for e in endpoints]
    assert "https://example.com/legal/terms-of-service" in urls
    assert "https://example.com/legal/privacy-policy" in urls
    assert "https://example.com/pricing" not in urls
    assert "https://example.com/assets/app.js" not in urls


@pytest.mark.asyncio
async def test_discover_from_wayback_cdx_parses_legal_urls(monkeypatch):
    """Verify Wayback CDX JSON output extracts historical 200-OK legal endpoints."""
    cdx_rows = [
        ["original"],
        ["https://example.com/terms"],
        ["https://example.com/privacy-policy"],
        ["https://example.com/static/js/privacy.js"],
        ["https://example.com/blog/company-update"],
    ]
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = cdx_rows

    mock_client = MagicMock()
    mock_client.get = AsyncMock(return_value=mock_resp)
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=False)

    monkeypatch.setattr(ed, "resolve_and_verify_hostname", lambda h: ["93.184.216.34"])
    with patch("app.services.endpoint_discovery.httpx.AsyncClient", return_value=mock_client):
        cdx_exact, endpoints = await discover_from_wayback_cdx("https://example.com/terms", "example.com")

    assert cdx_exact is True
    urls = [e["url"] for e in endpoints]
    assert "https://example.com/terms" in urls
    assert "https://example.com/privacy-policy" in urls
    assert all(not u.endswith(".js") for u in urls)
    assert "https://example.com/blog/company-update" not in urls


@pytest.mark.asyncio
async def test_active_crawl_inspect_element_and_js_linkfinder(monkeypatch):
    """Verify active DOM inspection + inline/external JS LinkFinder extraction finds legal paths when sitemap is missing."""
    home_html = """<!DOCTYPE html>
    <html><head><title>App</title></head><body>
      <footer>
        <a href="https://openai.com/policies/terms-of-use">Terms of use</a>
        <a href="/about">About</a>
      </footer>
      <script>
        window.__ROUTES = { privacy: "/policies/privacy-policy", blog: "/blog/hello" };
      </script>
      <script src="/static/footer-routes.js"></script>
    </body></html>"""

    js_bundle = 'const links = ["/legal/acceptable-use", "/assets/logo.png"];'

    async def mock_get(url, **kwargs):
        if url == "https://chatgpt.com":
            return (200, url, "text/html", home_html)
        if url == "https://chatgpt.com/legal":
            return (404, url, "text/html", "")
        if url == "https://chatgpt.com/static/footer-routes.js":
            return (200, url, "application/javascript", js_bundle)
        return None

    monkeypatch.setattr(ed, "_ssrf_safe_get", mock_get)
    monkeypatch.setattr(ed, "_run_katana_if_available", AsyncMock(return_value=[]))

    endpoints, target_fetched, used_katana, target_status = await discover_from_active_crawl(
        "https://chatgpt.com/legal",
        "https://chatgpt.com",
        "chatgpt.com",
    )

    assert target_fetched is None
    assert target_status == 404
    assert used_katana is False
    urls = [e["url"] for e in endpoints]
    assert "https://openai.com/policies/terms-of-use" in urls
    assert "https://chatgpt.com/policies/privacy-policy" in urls
    assert "https://chatgpt.com/legal/acceptable-use" in urls
    assert "https://chatgpt.com/about" not in urls


@pytest.mark.asyncio
async def test_analyze_rejects_mismatched_endpoint_outright_for_url_and_paste(monkeypatch):
    """Verify that if site discovery finds the real endpoints (e.g. for chatgpt.com/legal), mismatched URLs are rejected immediately."""
    disc_res = SiteLegalDiscoveryResult(
        endpoints=[
            {"url": "https://openai.com/policies/terms-of-use", "source": "dom_inspect"},
            {"url": "https://openai.com/policies/privacy-policy", "source": "wayback_cdx"},
            {"url": "https://openai.com/policies/cookie-policy", "source": "sitemap"},
            {"url": "https://openai.com/policies/business-terms", "source": "sitemap"},
            {"url": "https://openai.com/policies/service-terms", "source": "sitemap"},
        ],
        has_sitemap=False,
        cdx_has_exact_target=False,
        sources_checked=["sitemap", "wayback_cdx", "dom_inspect", "js_linkfinder"],
        target_fetched=None,
        target_http_status=404,
    )

    with patch("app.routes.policies.discover_site_legal_endpoints", AsyncMock(return_value=disc_res)), \
         patch("app.routes.policies.safe_fetch_page", side_effect=AssertionError("Should reject before slow fallback scraping")):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # 1. Via URL mode
            resp_url = await client.post("/api/policies/analyze", json={"url": "https://chatgpt.com/legal"})
            assert resp_url.status_code == 400
            body_url = resp_url.json()
            detail = body_url["detail"]
            assert "https://chatgpt.com/legal" in detail
            assert "http 404" in detail.lower()
            assert "checked sitemap" not in detail.lower()
            assert "discovered legal endpoints" not in detail.lower()
            assert "please submit one of these" not in detail.lower()
            assert len(body_url["suggested_endpoints"]) == 4
            assert "https://openai.com/policies/terms-of-use" in body_url["suggested_endpoints"]

            # 2. User Pasted mode
            pasted = (
                "Some user pasted text claiming to be from chatgpt.com/legal. "
                "Disputes are resolved via arbitration and subscriptions renew monthly."
            )
            resp_paste = await client.post(
                "/api/policies/analyze",
                json={"url": "https://chatgpt.com/legal", "raw_text": pasted},
            )
            assert resp_paste.status_code == 400
            body_paste = resp_paste.json()
            assert "https://chatgpt.com/legal" in body_paste["detail"]
            assert len(body_paste["suggested_endpoints"]) == 4


@pytest.mark.asyncio
async def test_analyze_uses_discovered_nested_endpoints_directly():
    """Verify directory URLs like /legal immediately descend into sitemap/CDX/DOM-discovered nested endpoints."""
    dir_url = "https://nested-disc.example/legal"
    nested_terms = "https://nested-disc.example/legal/terms-of-service"
    disc_res = SiteLegalDiscoveryResult(
        endpoints=[
            {"url": nested_terms, "source": "sitemap"},
            {"url": "https://nested-disc.example/legal/privacy-policy", "source": "sitemap"},
        ],
        has_sitemap=True,
        cdx_has_exact_target=False,
        sources_checked=["sitemap", "wayback_cdx", "dom_inspect"],
        target_fetched=None,
    )
    terms_html = """<!DOCTYPE html>
    <html><head><title>Nested Terms of Service</title></head><body><main>
    <h1>Nested Terms of Service</h1>
    <p>Effective Date: December 10, 2026.</p>
    <p>All disputes shall be resolved via binding individual arbitration and you waive class action rights.</p>
    <p>Subscriptions renew automatically unless cancelled before the billing cycle.</p>
    </main></body></html>"""

    async def mock_fetch(u):
        if u == nested_terms:
            return terms_html, nested_terms, 200
        raise Exception("Unexpected fetch: " + u)

    with patch("app.routes.policies.discover_site_legal_endpoints", AsyncMock(return_value=disc_res)), \
         patch("app.routes.policies.safe_fetch_page", side_effect=mock_fetch):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.post("/api/policies/analyze", json={"url": dir_url})
            assert resp.status_code == 200, resp.text
            data = resp.json()
            assert data["canonical_url"] == nested_terms
            assert "Nested Terms of Service" in data["title"]


def test_is_nested_under_directory():
    assert is_nested_under_directory("https://example.com/legal/terms", "https://example.com/legal") is True
    assert is_nested_under_directory("https://example.com/legal/us/privacy", "https://example.com/legal/") is True
    assert is_nested_under_directory("https://example.com/policies/terms", "https://example.com/legal") is False
    assert is_nested_under_directory("https://other.com/legal/terms", "https://example.com/legal") is False


@pytest.mark.asyncio
async def test_company_lookup_uses_sitemap_cdx_and_active_discovery(monkeypatch):
    """Verify discover_policy_urls uses discover_site_legal_endpoints on the go and excludes .well-known/blog noise."""
    from app.services import discovery as discovery_mod
    from app.services.url_guard import is_recognized_legal_endpoint

    assert is_recognized_legal_endpoint("https://chatgpt.com/.well-known/security.txt")[0] is False

    discovery_mod._query_cache.clear()
    disc_res = SiteLegalDiscoveryResult(
        endpoints=[
            {"url": "https://unlistedcorp.example/terms", "source": "sitemap"},
            {"url": "https://unlistedcorp.example/privacy", "source": "wayback_cdx"},
            {"url": "https://unlistedcorp.example/.well-known/security.txt", "source": "dom_inspect"},
            {"url": "https://unlistedcorp.example/27738009/the-brave-new-world-of-privacy-and-artificial-intelligence", "source": "wayback_cdx"},
        ],
        has_sitemap=True,
        cdx_has_exact_target=False,
        sources_checked=["sitemap", "wayback_cdx", "dom_inspect"],
    )

    monkeypatch.setattr(discovery_mod, "crawl_homepage_for_policy_links", AsyncMock(return_value=[]))
    monkeypatch.setattr(discovery_mod, "_first_resolvable_probe_url", lambda urls: urls[0] if urls else None)
    monkeypatch.setattr(discovery_mod, "discover_site_legal_endpoints", AsyncMock(return_value=disc_res))
    monkeypatch.setattr(discovery_mod, "probe_canonical_endpoints", AsyncMock(return_value=[]))
    monkeypatch.setattr(discovery_mod, "search_engine_fallback", AsyncMock(return_value=[]))

    res = await discovery_mod.discover_policy_urls("unlistedcorp.example")
    urls = [c["url"] for c in res["candidates"]]
    assert "https://unlistedcorp.example/terms" in urls
    assert "https://unlistedcorp.example/privacy" in urls
    assert "https://unlistedcorp.example/.well-known/security.txt" not in urls
    assert not any("27738009" in u for u in urls)
    sources = {c["url"]: c["source"] for c in res["candidates"]}
    assert sources["https://unlistedcorp.example/terms"] == "sitemap"
    assert sources["https://unlistedcorp.example/privacy"] == "wayback_cdx"
