/**
 * URL and Identifier Sanitization Utilities (OWASP A05:2025 Injection / XSS Defense).
 */

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

/**
 * Strip ASCII control characters and zero-width whitespace before scheme inspection.
 */
function cleanRawUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  let result = '';
  for (let i = 0; i < rawUrl.length; i += 1) {
    const code = rawUrl.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      result += rawUrl[i];
    }
  }
  return result.trim();
}

/**
 * Validate and sanitize a URL for safe use in <a href> or <Link to>.
 * Permits only http://, https://, or safe single-slash relative paths (/terms, /policies/...).
 * Rejects javascript:, data:, vbscript:, file:, protocol-relative //evil.com, and embedded credentials.
 * @param {string} rawUrl
 * @returns {string | null}
 */
export function getSafeHref(rawUrl) {
  const cleaned = cleanRawUrl(rawUrl);
  if (!cleaned || cleaned.length > 2048) return null;

  // Allow safe internal relative paths starting with a single '/' (reject '//' protocol-relative)
  if (cleaned.startsWith('/')) {
    if (cleaned.startsWith('//') || cleaned.startsWith('/\\')) {
      return null;
    }
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol !== 'http:' && protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Return true only if the URL is a safe http:// or https:// URL without embedded credentials.
 * @param {string} rawUrl
 * @returns {boolean}
 */
export function isSafeHttpUrl(rawUrl) {
  const safe = getSafeHref(rawUrl);
  return Boolean(safe && (safe.startsWith('http://') || safe.startsWith('https://')));
}

/**
 * Validate resource identifiers before interpolating into API routes.
 * @param {string} id
 * @returns {boolean}
 */
export function isSafeIdentifier(id) {
  return typeof id === 'string' && SAFE_ID_REGEX.test(id.trim());
}

export const LEGAL_URL_REJECTION_MESSAGE =
  'This URL does not point to a recognized legal document. Please submit a valid legal document URL.';

const STRIP_DOC_EXTENSIONS_RE = /\.(?:html?|xhtml|php|aspx?|jsp|md|markdown|txt|pdf|rst|adoc|xml|json)$/i;
const LOCALE_SEGMENT_RE = /^[a-z]{2}(?:-[a-z]{2,4})?$/i;

const LEGAL_PATH_TOKENS = new Set([
  'legal', 'legals', 'legalities',
  'terms', 'tos', 'tou', 'tnc', 'tncs', 'eula', 'aup', 'msa', 'sla', 'dpa',
  'privacy', 'privacies',
  'policy', 'policies',
  'agreement', 'agreements',
  'license', 'licenses', 'licence', 'licences', 'licensing', 'copying',
  'disclaimer', 'disclaimers',
  'gdpr', 'ccpa', 'cpra', 'hipaa', 'coppa', 'ferpa', 'dpf',
  'dmca', 'copyright', 'trademark', 'trademarks',
  'imprint', 'impressum',
  'subprocessor', 'subprocessors',
  'arbitration', 'compliance', 'disclosure', 'disclosures',
  'security',
  'datenschutz', 'agb', 'nutzungsbedingungen',
  'confidentialite', 'cgu', 'cgv',
  'terminos', 'privacidad',
  'termini', 'informativa',
  'termos', 'privacidade',
]);

const LEGAL_COMPOUND_WORDS = new Set([
  'termsofservice', 'termsofuse', 'termsandconditions', 'termsconditions',
  'privacypolicy', 'privacynotice', 'privacystatement', 'privacyguidelines',
  'cookiepolicy', 'cookienotice', 'cookieconsent',
  'useragreement', 'serviceagreement', 'servicesagreement',
  'subscriberagreement', 'customeragreement', 'licenseagreement',
  'enduseragreement', 'enduserlicenseagreement',
  'acceptableuse', 'acceptableusepolicy',
  'sitepolicy', 'datapolicy', 'dataprivacy', 'dataprotection', 'dataprocessing',
  'legalnotice', 'legalnotices', 'legalterms', 'legalinfo', 'legalinformation',
  'codeofconduct', 'communityguidelines', 'communitystandards',
  'conditionsofuse', 'conditionsofsale',
  'yourprivacychoices', 'privacychoices',
  'trustcenter', 'refundpolicy', 'cancellationpolicy',
  'mentionslegales', 'avisolegal',
]);

const COOKIE_QUALIFIER_TOKENS = new Set([
  'policy', 'policies', 'notice', 'notices', 'statement',
  'preferences', 'settings', 'consent', 'legal', 'privacy',
  'terms', 'use', 'banner', 'declaration', 'info',
]);

const LEGAL_SUBDOMAIN_PREFIXES = new Set([
  'legal', 'policies', 'policy', 'privacy', 'terms', 'tos', 'trust',
]);

const NON_LEGAL_ROUTE_PREFIXES = new Set([
  'r', 'wiki', 'watch', 'shorts', 'playlist', 'issues', 'pull', 'pulls', 'commit', 'commits', 'search', '.well-known',
]);

const BLOG_OR_EDITORIAL_DIRS = new Set([
  'blog', 'blogs', 'news', 'article', 'articles', 'post', 'posts',
  'story', 'stories', 'tag', 'tags', 'category', 'categories', 'press', 'podcast', 'videos',
]);
const NUMERIC_ID_OR_YEAR_RE = /^(?:\d{4,}|(?:19|20)\d{2})$/;
const LEGAL_DIR_PARENTS = new Set([
  'legal', 'legals', 'policies', 'policy', 'site-policy', 'site-policies',
  'legal-notices', 'legal-info', 'legal-information', 'legal-terms',
  'trust', 'trust-center', 'compliance', 'governance',
  'terms', 'privacy', 'blob', 'tree', 'docs',
]);

function safeDecode(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function segmentHasLegalSignal(segment) {
  const decoded = safeDecode(segment).trim().toLowerCase();
  if (!decoded) return false;

  const stem = decoded.replace(STRIP_DOC_EXTENSIONS_RE, '');
  if (!stem) return false;

  const compact = stem.replace(/[^a-z0-9]/g, '');
  if (LEGAL_COMPOUND_WORDS.has(compact)) {
    return true;
  }

  const tokens = stem.split(/[-_.\s:+]+/).filter(Boolean);
  if (tokens.length === 0) return false;

  const tokenSet = new Set(tokens);
  for (const tok of tokenSet) {
    if (LEGAL_PATH_TOKENS.has(tok)) {
      return true;
    }
  }

  if (tokenSet.has('acceptable') && tokenSet.has('use')) return true;
  if (tokenSet.has('code') && tokenSet.has('conduct')) return true;
  if (tokenSet.has('community') && (tokenSet.has('guidelines') || tokenSet.has('standards') || tokenSet.has('rules'))) {
    return true;
  }
  if (tokenSet.has('data') && (tokenSet.has('protection') || tokenSet.has('privacy') || tokenSet.has('processing') || tokenSet.has('policy'))) {
    return true;
  }
  if (tokenSet.has('conditions') && (tokenSet.has('use') || tokenSet.has('sale') || tokenSet.has('service'))) {
    return true;
  }
  if (tokenSet.has('cookie') || tokenSet.has('cookies')) {
    if (tokens.length === 1) return true;
    for (const q of COOKIE_QUALIFIER_TOKENS) {
      if (tokenSet.has(q)) return true;
    }
  }

  return false;
}

/**
 * Return true only if the URL points to a recognized legal document endpoint,
 * legal directory/sourcetree path, or dedicated legal subdomain.
 * @param {string} rawUrl
 * @returns {boolean}
 */
export function isRecognizedLegalUrl(rawUrl) {
  const safe = getSafeHref(rawUrl);
  if (!safe) return false;

  let pathname = '';
  let hostname = '';

  if (safe.startsWith('/')) {
    const qIdx = safe.indexOf('?');
    const hIdx = safe.indexOf('#');
    const cut = [qIdx, hIdx].filter((i) => i !== -1);
    pathname = cut.length ? safe.slice(0, Math.min(...cut)) : safe;
  } else {
    try {
      const parsed = new URL(safe);
      pathname = parsed.pathname || '';
      hostname = (parsed.hostname || '').toLowerCase().replace(/\.+$/, '');
    } catch {
      return false;
    }
  }

  const segments = pathname.split('/').filter(Boolean);
  if (segments.length > 0) {
    const firstSeg = safeDecode(segments[0]).toLowerCase();
    if (NON_LEGAL_ROUTE_PREFIXES.has(firstSeg)) {
      if (!(firstSeg === 'wiki' && segments.length >= 2 && safeDecode(segments[1]).toLowerCase().startsWith('policy:'))) {
        return false;
      }
    }
    const lowerSegs = segments.map((s) => safeDecode(s).toLowerCase());
    if (lowerSegs.some((s) => ['issues', 'pull', 'pulls', 'commit', 'commits', 'discussions', 'actions'].includes(s))) {
      return false;
    }
  }

  const decodedSegs = segments.map((s) => safeDecode(s).trim().toLowerCase());
  const hasLegalDirParent = decodedSegs.slice(0, -1).some((s) =>
    LEGAL_DIR_PARENTS.has(s.replace(STRIP_DOC_EXTENSIONS_RE, '')),
  );

  if (!hasLegalDirParent && decodedSegs.length >= 1) {
    const parentSegs = decodedSegs.slice(0, -1);
    if (parentSegs.some((s) => NUMERIC_ID_OR_YEAR_RE.test(s) || BLOG_OR_EDITORIAL_DIRS.has(s))) {
      return false;
    }
    const leafStem = decodedSegs[decodedSegs.length - 1].replace(STRIP_DOC_EXTENSIONS_RE, '');
    const leafTokens = leafStem.split(/[-_.\s:+]+/).filter(Boolean);
    if (leafTokens.length >= 6) {
      return false;
    }
  }

  if (segments.some(segmentHasLegalSignal)) {
    return true;
  }

  if (hostname) {
    const labels = hostname.split('.').filter((lbl) => lbl && lbl !== 'www');
    if (labels.length >= 3 && LEGAL_SUBDOMAIN_PREFIXES.has(labels[0])) {
      if (segments.length === 0 || segments.every((s) => LOCALE_SEGMENT_RE.test(s))) {
        return true;
      }
    }
  }

  return false;
}
