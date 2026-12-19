"""Tests for enhanced policy extractor and JavaScript hydration engine."""
import pytest
from app.services.extractor import (
    extract_policy_content,
    extract_js_hydration_policy,
    evaluate_inline_scripts_with_node,
    ExtractionError,
)


def test_standard_html_extraction():
    """Verify primary extraction on standard static HTML."""
    html = """
    <!DOCTYPE html>
    <html>
    <head><title>Acme Terms of Service</title></head>
    <body>
    <main>
        <h1>Acme Terms of Service Agreement</h1>
        <p>Effective Date: November 2026</p>
        <p>By using the Acme platform, you expressly agree to be bound by these legal terms and conditions.</p>
        <p>All accounts must be registered with accurate information and kept confidential at all times.</p>
        <p>You agree to submit all legal disputes to binding individual arbitration rather than jury trials.</p>
    </main>
    </body>
    </html>
    """
    title, text, warnings = extract_policy_content(html)
    assert "Acme Terms of Service" in title
    assert "binding individual arbitration" in text
    assert len(text) > 100


def test_js_hydration_extraction_spa_pattern():
    """Verify JavaScript hydration extraction for SPA frameworks (evaluating serialized window state stores)."""
    html = """
    <!DOCTYPE html>
    <html>
    <head><title>Terms of use</title></head>
    <body>
        <div id="mountroot"></div>
        <script>
        window["__static_page_data__"] = {
            "details": [
                {
                    "description": "Welcome to our marketplace platform. This document is an electronic record published under Information Technology Rules."
                },
                {
                    "description": "1. User Account, Password, and Security: Users must maintain the confidentiality of their login credentials and are responsible for all account activities."
                },
                {
                    "description": "2. Platform Services: The Platform enables registered users to purchase merchandise and track deliveries subject to standard return policies."
                }
            ]
        };
        </script>
    </body>
    </html>
    """
    title, text, warnings = extract_policy_content(html)
    assert "Terms of use" in title
    assert "electronic record published" in text
    assert "User Account, Password, and Security" in text
    assert any("JavaScript" in w for w in warnings)


def test_nextjs_data_hydration():
    """Verify Next.js __NEXT_DATA__ JSON script extraction."""
    html = """
    <!DOCTYPE html>
    <html>
    <head><title>NextJS Privacy Policy</title></head>
    <body>
        <div id="__next"></div>
        <script id="__NEXT_DATA__" type="application/json">
        {
            "props": {
                "pageProps": {
                    "content": "This Privacy Policy describes how we collect, process, and safeguard your personal data across our cloud services.",
                    "details": [
                        "We do not sell personal information to third parties under any circumstances.",
                        "Data is retained only as long as necessary to provide active subscriptions and meet regulatory obligations."
                    ]
                }
            }
        }
        </script>
    </body>
    </html>
    """
    title, text, warnings = extract_policy_content(html)
    assert "NextJS Privacy Policy" in title
    assert "how we collect, process, and safeguard" in text
    assert "sell personal information" in text


def test_node_vm_sandboxed_evaluation():
    """Verify sandboxed Node.js VM evaluation extracts dynamically computed variables."""
    script_html = """
    <script>
    window.dynamicTerms = {
        title: "Dynamic Evaluation Policy",
        body: [
            "Users must comply with all acceptable use policies and community conduct guidelines.",
            "Any unauthorized automated scraping, reverse engineering, or denial of service attacks will result in immediate termination."
        ]
    };
    </script>
    """
    res = evaluate_inline_scripts_with_node(script_html)
    assert "acceptable use policies" in res
    assert "unauthorized automated scraping" in res


def test_empty_html_raises_extraction_error():
    """Verify that completely blank or unparseable HTML raises ExtractionError."""
    html = "<html><body><div id='root'></div></body></html>"
    with pytest.raises(ExtractionError) as exc_info:
        extract_policy_content(html)
    assert "empty or suspiciously short" in str(exc_info.value)


def test_plain_text_license_extraction():
    """Verify text/plain documents without HTML tags extract cleanly."""
    plain = (
        "Apache License, Version 2.0\n\n"
        "1. Definitions. 'License' shall mean the terms and conditions for use, reproduction, and distribution.\n"
        "2. Grant of Copyright License. Subject to the terms and conditions of this License, each Contributor grants you a perpetual copyright license.\n"
        "3. Grant of Patent License. Each Contributor hereby grants to You a perpetual, worldwide, non-exclusive patent license."
    )
    title, text, warnings = extract_policy_content(plain)
    assert "Apache License" in title
    assert "Grant of Copyright License" in text
    assert len(text) > 200


def test_main_container_preserved_when_nav_inside_main():
    """Verify DOM fallback retries without stripping nav/header/aside if stripping them empties <main>."""
    html = """
    <html><head><title>Cloud Legal Hub</title></head><body>
    <main>
      <nav>
        <h1>Legal Agreements and Terms of Service</h1>
        <p>By accessing or using our cloud services, you agree to be bound by these terms, acceptable use rules, and dispute resolution clauses.</p>
        <p>All customer data remains confidential and subject to our enterprise data processing addendum and security controls.</p>
      </nav>
    </main>
    </body></html>
    """
    title, text, warnings = extract_policy_content(html)
    assert "Cloud Legal Hub" in title
    assert "acceptable use rules" in text


def test_node_vm_extracts_top_level_var_and_stubs_dom():
    """Verify Node VM sandbox handles top-level var declarations and basic document.querySelector calls."""
    script_html = """
    <script>
    var content = {
        pageContent: {
            legalText: "This Privacy Policy explains how connected fitness devices collect GPS workout telemetry and account information."
        }
    };
    if (document.querySelector("#missing") === null) {
        window.__App_Data = {
            terms: "Users must maintain account security and comply with all applicable regional privacy and acceptable use laws."
        };
    }
    </script>
    """
    res = evaluate_inline_scripts_with_node(script_html)
    assert "GPS workout telemetry" in res
    assert "regional privacy and acceptable use laws" in res


def test_canonical_locale_fetch_url_pins_geo_sensitive_endpoints():
    """Verify geo-IP sensitive endpoints are pinned to canonical English/US fetch URLs."""
    from app.services.extractor import canonical_locale_fetch_url

    assert canonical_locale_fetch_url("https://policies.google.com/privacy") == "https://policies.google.com/privacy?hl=en&gl=US"
    assert canonical_locale_fetch_url("https://policies.google.com/terms") == "https://policies.google.com/terms?hl=en&gl=US"
    # Preserve explicit user-supplied locale params
    assert canonical_locale_fetch_url("https://policies.google.com/privacy?gl=IN") == "https://policies.google.com/privacy?gl=IN&hl=en"
    assert canonical_locale_fetch_url("https://policies.google.com/privacy?hl=fr&gl=FR") == "https://policies.google.com/privacy?hl=fr&gl=FR"

    # Pin neutral Spotify legal URLs to /us/legal/, preserve explicit regional paths
    assert (
        canonical_locale_fetch_url("https://www.spotify.com/legal/end-user-agreement/")
        == "https://www.spotify.com/us/legal/end-user-agreement/"
    )
    assert (
        canonical_locale_fetch_url("https://www.spotify.com/in-en/legal/end-user-agreement/")
        == "https://www.spotify.com/in-en/legal/end-user-agreement/"
    )

    # Unrelated URLs remain unchanged
    assert canonical_locale_fetch_url("https://discord.com/terms") == "https://discord.com/terms"


def test_strip_geo_redirect_url_preserves_locale_neutral_canonical():
    """Verify geo-IP locale redirects do not pollute stored canonical URLs."""
    from app.services.extractor import strip_geo_redirect_url

    assert (
        strip_geo_redirect_url(
            "https://policies.google.com/privacy",
            "https://policies.google.com/privacy?hl=en&gl=US",
        )
        == "https://policies.google.com/privacy"
    )
    assert (
        strip_geo_redirect_url(
            "https://www.spotify.com/legal/end-user-agreement/",
            "https://www.spotify.com/in-en/legal/end-user-agreement/",
        )
        == "https://www.spotify.com/legal/end-user-agreement/"
    )
    assert (
        strip_geo_redirect_url(
            "https://www.spotify.com/legal/end-user-agreement/",
            "https://www.spotify.com/us/legal/end-user-agreement/",
        )
        == "https://www.spotify.com/legal/end-user-agreement/"
    )
    assert (
        strip_geo_redirect_url(
            "https://www.take2games.com/privacy/",
            "https://www.take2games.com/privacy/en-US/",
        )
        == "https://www.take2games.com/privacy/"
    )
    # Real content redirects must still be preserved
    assert (
        strip_geo_redirect_url(
            "https://example.com/tos",
            "https://example.com/terms-of-service",
        )
        == "https://example.com/terms-of-service"
    )
    assert (
        strip_geo_redirect_url(
            "https://example.com/privacy",
            "https://legal.example.com/privacy",
        )
        == "https://legal.example.com/privacy"
    )


def test_policy_fetch_url_recovers_legacy_geo_redirected_canonical():
    """Verify recheck/reanalyze uses locale-neutral policy.url when legacy canonical_url was geo-redirected."""
    from app.routes.policies import _policy_fetch_url

    assert _policy_fetch_url({
        "url": "https://www.spotify.com/legal/end-user-agreement/",
        "canonical_url": "https://www.spotify.com/in-en/legal/end-user-agreement/",
    }) == "https://www.spotify.com/legal/end-user-agreement/"

    assert _policy_fetch_url({
        "url": "https://www.take2games.com/privacy/",
        "canonical_url": "https://www.take2games.com/privacy/en-US/",
    }) == "https://www.take2games.com/privacy/"

    assert _policy_fetch_url({
        "url": "https://example.com/tos",
        "canonical_url": "https://example.com/terms-of-service",
    }) == "https://example.com/terms-of-service"

