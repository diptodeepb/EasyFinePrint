import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getSafeHref,
  isSafeHttpUrl,
  isSafeIdentifier,
  isRecognizedLegalUrl,
} from '../src/lib/safeUrl.js';

test('getSafeHref permits safe http/https and relative paths', () => {
  assert.equal(getSafeHref('https://example.com/terms'), 'https://example.com/terms');
  assert.equal(getSafeHref('http://example.com/privacy'), 'http://example.com/privacy');
  assert.equal(getSafeHref('/terms'), '/terms');
  assert.equal(getSafeHref('/policies/pol_abc123'), '/policies/pol_abc123');
});

test('getSafeHref blocks XSS schemes, protocol-relative URLs, and credentials', () => {
  const unsafe = [
    'javascript:alert(1)',
    '  JaVaScRiPt:alert(document.cookie)',
    'javascript\x00:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    '//evil.example.com/phish',
    '/\\evil.example.com',
    'https://user:pass@example.com/terms',
    '',
    null,
    undefined,
  ];
  for (const val of unsafe) {
    assert.equal(getSafeHref(val), null, `Expected unsafe URL to return null: ${String(val)}`);
  }
});

test('isSafeHttpUrl enforces http/https only', () => {
  assert.equal(isSafeHttpUrl('https://github.com/terms'), true);
  assert.equal(isSafeHttpUrl('/terms'), false);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
});

test('isSafeIdentifier validates safe resource IDs only', () => {
  assert.equal(isSafeIdentifier('pol_123abcXYZ'), true);
  assert.equal(isSafeIdentifier('snp_001-test'), true);
  assert.equal(isSafeIdentifier('../etc/passwd'), false);
  assert.equal(isSafeIdentifier('pol_123?admin=true'), false);
  assert.equal(isSafeIdentifier('pol_$ne'), false);
  assert.equal(isSafeIdentifier(''), false);
});

test('isRecognizedLegalUrl accepts standard, nested DIR, sourcetree, and legal subdomain URLs', () => {
  const valid = [
    '/terms',
    '/privacy',
    'https://example.com/legal',
    'https://example.com/terms',
    'https://example.com/privacy',
    'https://example.com/terms-of-service',
    'https://example.com/privacy-policy',
    'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service',
    'https://www.spotify.com/legal/end-user-agreement/',
    'https://redditinc.com/policies/user-agreement',
    'https://github.com/org/repo/blob/main/docs/TERMS_OF_USE.md',
    'https://github.com/org/repo/blob/main/LICENSE',
    'https://github.com/org/repo/tree/main/legal',
    'https://policies.google.com/',
    'https://privacy.example.com/en/',
    'https://example.com/cookie-policy',
    'https://example.com/cookies',
  ];
  for (const url of valid) {
    assert.equal(isRecognizedLegalUrl(url), true, `Expected legal URL to be accepted: ${url}`);
  }
});

test('isRecognizedLegalUrl rejects homepages, non-legal paths, blogs, and repo roots', () => {
  const invalid = [
    'https://google.com',
    'https://example.com/',
    'https://example.com/about',
    'https://example.com/pricing',
    'https://example.com/blog/hello-world',
    'https://example.com/products/terminal',
    'https://allrecipes.com/recipe/10813/best-chocolate-chip-cookies/',
    'https://github.com/torvalds/linux',
    'https://github.com/torvalds/linux/tree/master/kernel',
    'https://github.com/facebook/react/issues/123',
    'https://en.wikipedia.org/wiki/Cat',
    'https://en.wikipedia.org/wiki/Privacy_policy',
    'https://reddit.com/r/privacy',
    'https://youtube.com/watch?v=dQw4w9WgXcQ',
    'https://example.com/search?q=privacy',
    'https://chatgpt.com/27738009/the-brave-new-world-of-privacy-and-artificial-intelligence',
    'https://example.com/2025/05/why-privacy-matters-in-ai',
    '/about',
  ];
  for (const url of invalid) {
    assert.equal(isRecognizedLegalUrl(url), false, `Expected non-legal URL to be rejected: ${url}`);
  }
});
