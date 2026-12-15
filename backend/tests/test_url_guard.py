"""Tests for SSRF prevention, URL validation, and IP range blocking."""
import pytest
from app.services.url_guard import (
    validate_url,
    is_ip_allowed,
    resolve_and_verify_hostname,
    is_recognized_legal_endpoint,
    is_legal_directory_url,
    is_likely_legal_document_text,
    URLValidationError,
)


def test_allowed_public_urls():
    url = "https://example.com/terms"
    parsed = validate_url(url)
    assert parsed.scheme == "https"
    assert parsed.hostname == "example.com"


def test_reject_credentials_in_url():
    with pytest.raises(URLValidationError, match="credentials"):
        validate_url("https://admin:secret@example.com/privacy")


def test_reject_invalid_schemes():
    for bad_url in [
        "file:///etc/passwd",
        "data:text/html,hello",
        "ftp://example.com/terms",
        "gopher://example.com",
    ]:
        with pytest.raises(URLValidationError, match="Invalid scheme"):
            validate_url(bad_url)


def test_reject_blocked_hostnames():
    for host in ["localhost", "metadata.google.internal", "instance-data", "corp.internal", "node.local"]:
        with pytest.raises(URLValidationError, match="Access to hostname"):
            validate_url(f"http://{host}/terms")


def test_reject_unsupported_ports():
    with pytest.raises(URLValidationError, match="Non-standard port"):
        validate_url("http://example.com:22/terms")
    with pytest.raises(URLValidationError, match="Non-standard port"):
        validate_url("http://example.com:3306/terms")


def test_ip_guard_loopback():
    for ip in ["127.0.0.1", "127.0.1.1", "127.255.255.255", "::1"]:
        allowed, reason = is_ip_allowed(ip)
        assert not allowed
        assert "Loopback" in reason


def test_ip_guard_private_rfc1918():
    for ip in ["10.0.0.1", "172.16.0.5", "172.31.255.254", "192.168.1.1", "fc00::1"]:
        allowed, reason = is_ip_allowed(ip)
        assert not allowed
        assert "Private" in reason


def test_ip_guard_cloud_metadata():
    for ip in ["169.254.169.254", "fd00:ec2::254"]:
        allowed, reason = is_ip_allowed(ip)
        assert not allowed
        assert "metadata" in reason.lower() or "link-local" in reason.lower()


def test_ip_guard_public_ips():
    for ip in ["8.8.8.8", "1.1.1.1", "93.184.216.34", "2606:4700:4700::1111"]:
        allowed, _ = is_ip_allowed(ip)
        assert allowed


def test_resolve_hostname_handles_oserror_and_unicode_error(monkeypatch):
    import errno
    import socket

    def raise_ebusy(*args, **kwargs):
        raise OSError(errno.EBUSY, "Device or resource busy")

    monkeypatch.setattr(socket, "getaddrinfo", raise_ebusy)
    with pytest.raises(URLValidationError, match="Unable to resolve domain 'gta.dev'"):
        resolve_and_verify_hostname("gta.dev")

    def raise_unicode_error(*args, **kwargs):
        raise UnicodeError("encoding with 'idna' codec failed")

    monkeypatch.setattr(socket, "getaddrinfo", raise_unicode_error)
    with pytest.raises(URLValidationError, match="Unable to resolve domain"):
        resolve_and_verify_hostname("bad..host")

    with pytest.raises(URLValidationError, match="Missing hostname"):
        resolve_and_verify_hostname("")


def test_recognized_legal_endpoints_accepted():
    valid_urls = [
        "/terms",
        "/privacy",
        "https://example.com/legal",
        "https://example.com/terms",
        "https://example.com/privacy",
        "https://example.com/terms-of-service",
        "https://example.com/privacy-policy",
        "https://docs.github.com/en/site-policy/github-terms/github-terms-of-service",
        "https://www.spotify.com/legal/end-user-agreement/",
        "https://redditinc.com/policies/user-agreement",
        "https://github.com/org/repo/blob/main/docs/TERMS_OF_USE.md",
        "https://github.com/org/repo/blob/main/LICENSE",
        "https://github.com/org/repo/tree/main/legal",
        "https://policies.google.com/",
        "https://privacy.thewaltdisneycompany.com/en/",
        "https://www.amazon.com/gp/help/customer/display.html?nodeId=GLSBYFE9MGKKQWW4",
    ]
    for url in valid_urls:
        ok, reason = is_recognized_legal_endpoint(url)
        assert ok, f"Expected legal URL to be accepted ({url}): {reason}"


def test_non_legal_urls_rejected():
    invalid_urls = [
        "https://google.com",
        "https://example.com/",
        "https://example.com/about",
        "https://example.com/pricing",
        "https://example.com/blog/hello-world",
        "https://example.com/products/terminal",
        "https://allrecipes.com/recipe/10813/best-chocolate-chip-cookies/",
        "https://github.com/torvalds/linux",
        "https://github.com/torvalds/linux/tree/master/kernel",
        "https://github.com/facebook/react/issues/123",
        "https://en.wikipedia.org/wiki/Cat",
        "https://en.wikipedia.org/wiki/Privacy_policy",
        "https://reddit.com/r/privacy",
        "https://youtube.com/watch?v=dQw4w9WgXcQ",
        "https://example.com/search?q=privacy",
        "https://chatgpt.com/27738009/the-brave-new-world-of-privacy-and-artificial-intelligence",
        "https://example.com/2025/05/why-privacy-matters-in-ai",
        "/about",
    ]
    for url in invalid_urls:
        ok, _ = is_recognized_legal_endpoint(url)
        assert not ok, f"Expected non-legal URL to be rejected: {url}"


def test_legal_directory_detection():
    assert is_legal_directory_url("https://example.com/legal") is True
    assert is_legal_directory_url("https://example.com/policies/") is True
    assert is_legal_directory_url("https://github.com/org/repo/tree/main/legal") is True
    assert is_legal_directory_url("https://policies.google.com/") is True
    assert is_legal_directory_url("https://example.com/terms") is False
    assert is_legal_directory_url("https://github.com/org/repo/blob/main/LICENSE") is False


def test_is_likely_legal_document_text():
    legal_sample = (
        "Terms of Service. Effective Date: January 1, 2026. "
        "All disputes shall be resolved through binding arbitration and you waive class action rights. "
        "We limit liability to the maximum extent permitted by governing law."
    )
    assert is_likely_legal_document_text(legal_sample, "Acme Terms of Service") is True

    non_legal_samples = [
        ("Chocolate Chip Cookies", "Preheat oven to 350F. Mix butter, brown sugar, granulated sugar, eggs, vanilla, flour, baking soda, and chocolate chips."),
        ("404 Not Found", "Sorry, the page you are looking for could not be found on our server. Please return to the homepage."),
        ("Sign In", "Welcome back! Enter your email address and password to log in to your account dashboard."),
    ]
    for title, body in non_legal_samples:
        assert is_likely_legal_document_text(body, title) is False
