# EasyFinePrint: System Architecture & Design Rationale

EasyFinePrint is an evidence-backed monitor for public Terms of Service and Privacy Policy changes. Its core architectural principle is:

> **KEEP FACTS AND INTERPRETATION SEPARATE.**
> Deterministic algorithms (hashing, difflib, schema validation) establish what text was retrieved and what changed. Probabilistic AI (Gemma 4 via Cloudflare Workers AI REST API) is used exclusively to explain bounded passages in plain English. AI never decides whether a policy changed, never invents excerpts, and never overwrites source evidence.

---

## 1. High-Level Architecture Diagram

```
                 +-----------------------------------------+
                 |   React 19 + Vite + Tailwind CSS SPA    |
                 |      (Vercel Static Edge - Free)        |
                 +--------------------+--------------------+
                                      |
                                      | HTTPS REST API (JSON)
                                      v
                 +--------------------+--------------------+
                 |           FastAPI Backend               |
                 |     (Vercel Serverless Function)        |
                 +--------------------+--------------------+
                                      |
         +----------------------------+----------------------------+
         |                            |                            |
         v                            v                            v
+------------------+         +------------------+         +------------------+
|    SSRF Guard    |         | Deterministic    |         | Evidence         |
|  & Safe Extractor|         | Diff Engine      |         | Validator        |
| - IP resolution  |         | - Paragraph diff |         | - Verbatim quote |
| - Redirect hops  |         | - SHA-256 hash   |         |   verification   |
| - Byte/time caps |         | - difflib ops    |         | - Drops claims   |
+--------+---------+         +--------+---------+         +--------+---------+
         |                            |                            |
         +----------------------------+----------------------------+
                                      |
                 +--------------------+--------------------+
                 |             External Services           |
                 |  - Gemma 4 (Cloudflare Workers AI REST) |
                 |  - MongoDB Atlas Free (M0 Cluster)      |
                 |  - Company Discovery Engine (0-Dep)     |
                 +-----------------------------------------+
```

---

## 2. Component Breakdown

### 2.1 Frontend (`frontend/`)

- **Technology**: React 19, Vite 8 (Rolldown route-level lazy code-splitting & vendor chunking), Tailwind CSS v4, Lucide React, React Router, CSS View Transitions API.
- **Role**: Client-side application for submitting policy URLs (with a prominent `OR` **Lookup by company name** button directly below the URL bar, quick samples `GitHub Terms`, `Discord Terms`, `Spotify Terms`, and `Google Privacy`, and a subtle parenthesized privacy note), performing instant company lookups, visualizing risk findings, inspecting permanent historical snapshots (`v1`, `v2`, ...), reviewing newest-first Diff Change Reports (4 per page, preserving authentic `#1`, `#2`, ... numbering), and stepping through one chronological diff at a time in place (`Previous` / `View more` / `Back to first` bottom bar + top `Change X of Y` stepper with independent scroll anchoring) or toggling continuous `View full source` comparison (side-by-side or unified on desktop, unified on mobile). Features custom dark/light-themed scrollbars, responsive 2x2 grid card view with centered odd cards on mobile, 8-per-page sliding window pagination, responsive 4-column tab navigation (`Clauses`, `Diffs`, `Log`, `Source Text`) without horizontal overflow, instant route scroll-to-top restoration, inline rejection cards inside `UrlForm.jsx` below the search bar with `"Did you mean?"` clickable endpoint suggestions (up to 4), discovery source badges (`Sitemap`, `Wayback CDX`, `JS LinkFinder`, `DOM Inspect`, `Katana`), a `Features` page with concise technical guarantee notes, and direct self-policy auditing. Pages include Home, PolicyDetail, Features, TermsOfUse (`/terms`), and PolicyDoc (`/privacy`, renamed to avoid browser adblocker and Brave Shields false-positive tracking interception). Both legal documents dynamically parse and render Markdown directly from `docs/TERMS_OF_USE.md` and `docs/PRIVACY_POLICY.md` via `MarkdownDocViewer.jsx`.
- **Frontend Security & XSS / CSP Hardening**:
  - External theme bootstrap (`frontend/public/theme-init.js`) eliminates inline `<script>` tags so `frontend/vercel.json` and root `vercel.json` enforce a strict `Content-Security-Policy` (`script-src 'self'`, `connect-src 'self' https:`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`) alongside `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, and `Referrer-Policy`.
  - `frontend/src/lib/safeUrl.js` (`getSafeHref`, `isSafeHttpUrl`, `isSafeIdentifier`, `isRecognizedLegalUrl`) sanitizes all dynamic `<a href>`, `<Link to>`, markdown links, form URLs, and API path identifiers against `javascript:`, `data:`, `vbscript:`, protocol-relative `//` links, and embedded credentials, and enforces recognized legal endpoint validation on both URL Link and Paste Text submissions, with `rel="noopener noreferrer"` enforced on external links.
  - `policiesCache.js` validates `sessionStorage` payloads before hydrating state, and `ErrorBoundary.jsx` masks internal JS error details in production builds.
- **Adaptive Theming Engine**:
  - Tri-state theme switcher ("Light", "Dark", "System") with active checkmarks and `localStorage` persistence.
  - First-time visitors default to Dark mode when no `theme` preference is stored in `localStorage`; selecting `"System"` follows the user's OS preference (`prefers-color-scheme`) and dynamically syncs with system mode shifts. A pre-mount external script (`/theme-init.js`) in `index.html` evaluates theme before DOM render to eliminate Flash of Unstyled Content (FOUC) without needing `'unsafe-inline'` in CSP.
  - Eye-comfort warm beige light palette (`#ece5d8` background, `#f5eedf` panels, `#faf5ec` elevated inputs, `#d5cbba` borders, `#1c1917` text) eliminating harsh white glare.
  - Radial outward curve animation using the CSS View Transitions API (`::view-transition-new(root)`), anchored to rounded trigger coordinates. Utilizes single-pass `flushSync` DOM batching, GPU-promoted compositor layers (`translateZ(0)`), mobile-tuned easing (`450ms` `cubic-bezier(0.22, 1, 0.36, 1)` on `max-width: 767px`; `850ms` `cubic-bezier(0.4, 0, 0.2, 1)` on desktop), and `.is-theme-transitioning` frame-budget protection (disabling `backdrop-filter`/transitions and pausing WebGL `DotGrid` + ambient keyframes mid-sweep) to maintain 60fps across mobile GPUs.
- **Session-Scoped Policy Caching & Stale-While-Revalidate (SWR)**:
  - **Zero-Latency In-App Routing**: Monitored policies are cached within the browser session via `frontend/src/lib/policiesCache.js` (in-memory state backed by `sessionStorage`). Navigating between client routes (`/`, `/features`, `/terms`, `/privacy`, `/policies/:id`) renders the dashboard table instantly with 0ms latency, zero layout shift, and zero loading spinners.
  - **Background Auto-Revalidation**: When cached data age exceeds `STALE_TIME_MS` (60 seconds), the dashboard transparently triggers a background revalidation request without blocking the UI or clearing the table. Periodic synchronization intervals and `visibilitychange` listeners automatically refresh data when the user refocuses the tab.
  - **Cache Invalidation on Mutation**: Submitting a new policy URL via the form or triggering re-analysis marks the session cache stale, guaranteeing newly created or re-evaluated policies appear immediately when returning to the dashboard.
  - **Refresh Throttling & 30-Second Cooldown**: The manual "Refresh" button bypasses cache to force a fresh GET request. Once the updated list is posted, the button is disabled for exactly 30 seconds with a real-time countdown (`Refresh (30s)` $\rightarrow$ `Refresh (29s)`). The cooldown timestamp persists in `sessionStorage`, preventing throttling bypasses via fast route switching.
- **Mobile & Modal Interaction Safety**:
  - **Auto-Closing Mobile Navigation**: Mobile theme selection or toggle interactions automatically close the mobile navigation drawer.
  - **Ghost-Click Elimination**: The mobile drawer's blurred backdrop consumes `onTouchEnd` and `onClick` with `e.preventDefault()` and `e.stopPropagation()`. Per W3C Touch Events specifications, preventing default on `touchend` suppresses synthetic mouse/click events, ensuring taps outside the drawer never trigger underlying input fields or buttons. Background scrolling is locked (`document.body.style.overflow = "hidden"`) while the drawer is open.
  - **Company Discovery Modal Ergonomics**: Full-screen backdrop dismissal across PC and mobile with drag-out protection (`isBackdropMouseDown` / `isBackdropTouchStart`) preventing inadvertent dismissal during text selection. Modal content clicks are isolated via `e.stopPropagation()`. Includes native `Escape` key handling and body scroll locking.
  - **Inline Input Clearing**: Text and URL inputs feature embedded rectangular "clear" buttons with live character boundary monitoring ($\le 2,048$ chars for URLs, $\le 200$ chars for titles, $\le 500,000$ chars for raw text).
- **Hosting**: Vercel Static Edge (Free tier, zero compute costs).

### 2.2 Backend (`backend/app/`)

- **Framework**: FastAPI with asynchronous endpoints (`httpx`, `motor`, `asyncio`).
- **Hosting**: Vercel Serverless Function (Python runtime via `api/index.py`).
- **Security & Safety Modules**:
  - `url_guard.py`: Blocks loopback, RFC 1918 private subnets, carrier-grade NAT, IANA non-global special-purpose blocks (`not ip.is_global`), IPv6 tunneling (`sixtofour`, `teredo`, `site_local`, `ipv4_mapped`), trailing-dot/internal hostnames, literal private IPs in structural `validate_url`, and cloud metadata endpoints (`169.254.169.254`, `fd00:ec2::254`). Handles DNS resolution failures gracefully via `URLValidationError`, re-validates destinations across redirect chains, and restricts allowed ports to `{80, 443}`. Also enforces legal endpoint and content recognition (`is_recognized_legal_endpoint`, `is_legal_directory_url`, `is_likely_legal_document_text`, `is_waf_or_bot_challenge`, `is_known_directory_url`) while filtering out non-legal routes (`/.well-known/`, numeric-ID/year blog slugs, social/wiki prefixes).
  - `endpoint_discovery.py`: Parallel multi-source legal endpoint discovery & verification service (`discover_site_legal_endpoints`) running `robots.txt` / `<sitemapindex>` / XML sitemap parsing, Internet Archive Wayback CDX API lookups (`statuscode:200`, `collapse=urlkey`), active DOM element inspection, inline & external JS LinkFinder regex extraction, and optional `katana -jc -headless` crawling under hop-by-hop SSRF validation.
  - `extractor.py`: Resilient, safe streaming HTTP fetch (`follow_redirects=False`) with strict byte limits (5 MB max), anti-tarpit timeouts (20s read, 10s connect), high-fidelity modern browser headers preventing anti-bot connection drops, and canonical locale pinning (`canonical_locale_fetch_url` pins `policies.google.com` to `?hl=en&gl=US` and neutral Spotify `/legal/...` paths to `/us/legal/...` to match Vercel's default U.S. function region; `strip_geo_redirect_url` prevents geo-IP redirects from polluting stored `canonical_url`). Also wired into `endpoint_discovery.py`'s target prefetch. Features a multi-tier extraction pipeline:
    1. Plain-text direct extraction for `text/plain` agreements and licenses.
    2. Primary `trafilatura` extraction (optimized for static legal articles).
    3. Secondary `BeautifulSoup` DOM cleaner and container parser (retaining `<main>`/`<article>` content even when `<nav>`/`<aside>` wraps main prose).
    4. Client-Side JavaScript Hydration parser (extracts rich legal text from React, Next.js `__NEXT_DATA__`, dynamic SPA stores, and Redux SSR state).
    5. Isolated Node.js V8 VM dynamic evaluation (`node:vm`) running with `--disallow-code-generation-from-strings`, `--max-old-space-size=64`, `codeGeneration: { strings: false, wasm: false }`, and stripped child `env` (zero inherited API keys/URIs), plus hop-by-hop SSRF-checked Node.js HTTP/2 fallback fetch and `archive.org`-pinned Wayback fallback.
  - `normalizer.py`: Unicode NFKC normalization, zero-width/invisible character stripping, line ending standardization, `fold_whitespace`, `compute_content_hash`, and `compute_whitespace_insensitive_hash` so cosmetic whitespace changes never trigger false diffs or duplicate snapshots.
  - `diff_engine.py`: Deterministic paragraph/line sequence matcher (`difflib`). Suppresses whitespace-only diffs (`has_changes: False` when folded whitespace matches) and categorizes substantive changes into separate additions, removals, and modifications.
  - `gemma.py`: Cloudflare Workers AI REST adapter for Gemma 4 (`@cf/google/gemma-4-26b-a4b-it`) with strict safety prompts isolating untrusted text inside `<UNTRUSTED_DOCUMENT_CONTENT>` tags. Computes an evidence-based consumer risk score (10 to 100) using diminishing-returns severity weighting and calibrated risk tiers: Low (0-30, Emerald), Moderate (31-55, Yellow), Elevated (56-74, Amber), and High (75-100, Rose) with specialized hazard multipliers for mandatory arbitration, court waivers, and bodily harm disclaimers.
  - `validator.py`: Server-side evidence checker. Ensures every quotation returned by the LLM is present verbatim in the source text.
  - `known_directory.py` & `discovery.py`: Expansive legal policy discovery service featuring an audited directory of **438+ leading platforms** (covering AI, Software Engineering, Programming Languages, Cloud, DevOps, Gaming, VPNs, Cybersecurity, Crypto, Finance, News, SaaS, E-Commerce, Quick-Commerce, Rideshare, Streaming, Hardware, and Telecom) with **869+ verified policy documents** and **282+ aliases** (`fb`, `yt`, `amzn`, `chatgpt`, `gta`, `rust`, `go`, `c++`, `spacex`, `xfinity`, etc.). For unlisted companies, `discovery.py` combines multi-TLD domain probing, homepage DOM footer crawling (`crawl_homepage_for_policy_links`), full `endpoint_discovery.py` resolution (Sitemap, Wayback CDX, DOM/JS LinkFinder, Katana), canonical endpoint probing, and search fallback under strict multi-hop SSRF validation, while also exposing `extract_nested_legal_links` and `generate_canonical_nested_urls` for nested directory resolution. The frontend modal includes a realistic stage-based progress bar, source badges, and 5-per-page pagination for companies with extensive policy resources.
  - `policies.py` & `legal/policies_data.py`: `policies.py` manages the 4-Tier Hybrid Policy Ingestion & Diff Engine, pre-ingestion legal endpoint verification (`_verify_site_endpoint_or_reject` across both Tier 3 paste and Tier 1 URL submissions, returning HTTP 400 with up to 4 `suggested_endpoints` on mismatch), nested legal directory resolution (`_resolve_legal_document_from_url`), non-legal document rejection (`_NonLegalDocumentError` returning HTTP 422), permanent historical snapshot retention (reusing existing/historical matching snapshots instead of creating oscillating duplicates), `_policy_fetch_url()` recovery for legacy geo-redirected `canonical_url`s during recheck/reanalysis, read-time normalization and hash recomputation in `list_policy_snapshots()` / `get_snapshot()`, canonical snapshot deduplication (`_deduplicate_snapshots_chronological`), clean Diff Change Report assembly (`_build_clean_diff_reports` supporting legacy coarse-diff splitting and explicit missing-snapshot notices without fabrication), single-pass clause risk scoring, Myers diff generation, self-policy intercept, exact-match baseline upgrade, and non-production `DELETE /api/policies/{id}` cascade deletion (universally disabled with `405` in production). Exposes `GET /api/policies/{id}/diffs` and `GET /api/policies/{id}/snapshots` alongside an **optimized single-roundtrip `GET /api/policies` pipeline** eliminating N+1 queries via pre-joined documents from `repositories.py:list_policies_with_details`. `legal/policies_data.py` reads `docs/TERMS_OF_USE.md` and `docs/PRIVACY_POLICY.md` directly (single source of truth with zero duplicated fallback text) and enforces exact domain-allowlisted `get_self_policy` resolution.
  - `health.py`: Anti-reconnaissance health check endpoint returning minimal status (`status: healthy`) without leaking internal AI models, provider names, environment modes, or database topologies to external scanners.
  - `security/` (`auth.py`, `rate_limiter.py`, `audit_logger.py`, `sanitizers.py`) & `main.py`: Implements OWASP Top 10 (2025) & API Security Top 10 (2023) middleware, including ASGI `BodySizeLimitMiddleware` (10 MB general, 256 KB tunnel, 64 KB discovery, including chunked streams), `SecurityHardeningMiddleware` (HSTS, strict CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy`, `Cache-Control: no-store`, `X-Request-ID`, `X-API-Version`, `TRACE`/`TRACK` blocking, `X-HTTP-Method-Override` / `X-Method-Override` / `X-HTTP-Method` rejection, universal `405` `DELETE` disablement in production, Origin/Fetch-Metadata CSRF checks, production `/docs`/`/openapi.json` disablement, and Vercel-aware sliding-window rate limiting), non-production constant-time `ADMIN_API_KEY` verification on `DELETE`, strict schema `extra="forbid"`, and structured JSON `SECURITY_EVENT` audit logging with SHA-256 IP anonymization and secret redaction.
  - `sentry_tunnel` (`/api/tunnel`): Same-origin Sentry envelope proxy validating `https://` scheme, no custom port, `*.sentry.io` hostname, and numeric `project_id` (`^[0-9]{1,20}$`) with `follow_redirects=False`. HTTP client logging (`httpx`/`httpcore`) is silenced to `WARNING` to prevent telemetry URL leakage.

### 2.3 Persistence Layer (`backend/app/db/`)

- **Database**: MongoDB Atlas Free (M0 sandbox cluster, 512 MB) or local MongoDB.
- **Collections & Indexes**:
  - `policies`: Tracked URLs, titles, and latest snapshot references. Indexed on `[("canonical_url", ASCENDING)]` (unique), `[("created_at", ASCENDING)]`, and `[("last_checked_at", DESCENDING)]` for index-covered dashboard sorting.
  - `snapshots`: Immutable version snapshots with content hashes and extracted text. Indexed on `[("policy_id", ASCENDING)]`, `[("checked_at", ASCENDING)]`, and `[("content_hash", ASCENDING)]`.
  - `analyses`: Stored risk and change evaluations with model IDs and validation outcomes. Includes an optimized compound index on `[("policy_id", ASCENDING), ("created_at", DESCENDING)]` for zero-overhead latest-analysis joins.
  - `check_events`: Chronological log of manual rechecks and extraction statuses.
  - `usage_counters`: Ephemeral operational metrics.
- **Single-Roundtrip Dashboard Aggregation**:
  - Implements `list_policies_with_details` in `repositories.py`.
  - In MongoDB mode, executes a single `$lookup` aggregation pipeline:
    - Sorts policies by `last_checked_at` descending up to the requested limit.
    - Correlates each policy with its latest analysis in a single sub-pipeline join.
    - Projects solely `provenance: 1` from the associated snapshot, eliminating megabytes of `extracted_text` payload transfers over the wire.
- **Security Hardening**:
  - Strict NoSQL injection defenses: All ID queries use strict alphanumeric validation and MongoDB `$eq` operator binding to prevent operator injection attacks.
- **Fallback**: Built-in async in-memory repository for local development and test isolation without database dependencies, utilizing an $O(N+M)$ single-pass dictionary lookup to pre-join latest analyses.

---

## 3. Data Flow

### Journey A: Policy Ingestion & Analysis

1. User submits a policy URL via direct link or pastes raw agreement text in **"Paste Text"** mode.
2. **SSRF & Legal Endpoint Guard First**: `url_guard` validates scheme (`http`/`https` only), authority (no inline credentials), port (`80`/`443`), and target hostnames, rejecting private/loopback/metadata targets with HTTP 400. `is_recognized_legal_endpoint` immediately rejects non-legal URLs (homepages, blogs, `.well-known/`, numeric/editorial slugs) with HTTP 400 in both URL Link and Paste Text modes.
3. **Parallel Site Endpoint Verification**: For unrecognized/unlisted domains, `endpoint_discovery` concurrently inspects `robots.txt`/XML sitemaps, Wayback CDX records, DOM elements, inline/external JS LinkFinder routes, and Katana (if present). If valid site endpoints exist and the submitted URL matches neither those endpoints nor a parent directory (and returns no legal document text), the request is rejected outright with HTTP 400 and up to 4 `suggested_endpoints`.
4. **Ingestion Tier Resolution**:
   - **Tier 3 (User-Provided Direct Ingestion)**: If `raw_text` is supplied, validates minimum length ($\ge 100$ characters) and canonical deduplication against system policies. Ingests with `extractor="user_pasted"`, `provenance="user_pasted"`, and attaches an explicit audit warning.
   - **Tier 1 (High-Fidelity Live Fetch & Nested Directory Resolution)**: Reuses prefetched HTML or streams HTML with anti-tarpit timeouts and desktop Chrome headers. Parses Trafilatura text, container DOM, and SPA hydration state; if the URL is a legal directory/hub, descends into discovered nested endpoints or canonical subpaths. Rejects live non-legal pages outright with HTTP 422 (`_NonLegalDocumentError`). Ingests valid documents with `provenance="live"`.
   - **Tier 2 (Wayback Machine Auto-Fallback)**: If live fetch fails or is blocked by an origin WAF (<100 characters extracted) and CDX did not confirm absence of a snapshot, queries the Internet Archive Wayback Machine Availability API (`https://archive.org/wayback/available?url=...`). Cleans archive chrome headers, verifies legal document content, and ingests with `provenance="archive"` plus timestamp warnings.
   - **Tier 4 (Zero-Drift Baseline Database Cache)**: If both live fetch and archive lookup are unavailable, retrieves existing database baseline snapshot with `reanalysis_status="cached_fallback"`.
5. `normalizer` cleans invisible characters and standardizes whitespace/line endings, computing both exact SHA-256 hashes and whitespace-folded hashes.
6. If retrieved text matches an existing historical snapshot (including whitespace-only equivalents), redundant model inference and duplicate snapshot writes are skipped, serving cached risk scores in <100ms.
7. If novel, baseline snapshot is persisted permanently in MongoDB with immutable `provenance` and `warnings`.
8. `gemma` evaluates high-risk clauses (disputes/arbitration, liability, human harm, renewal, privacy) using isolated JSON prompting with Gemma 4 on Cloudflare Workers AI.
9. `validator` validates all quoted excerpts against the snapshot. Unsupported findings are dropped.
10. Frontend renders executive summary, finding cards, provenance warning banners, and verified source quotes.

### Journey B: Recheck Tracked Policy

1. User clicks "Check for Updates" on a tracked policy.
2. `extractor` attempts a live fetch of the target policy URL.
   - _If live fetch blocks (e.g., origin CDN/WAF challenge)_: The engine automatically queries Tier 2 (Wayback Machine Availability API) for the latest public snapshot. If a newer archive record is available, it is ingested for diff analysis.
   - _If both live fetch and archive fail_: Check event is recorded as `extraction_failed`; all previously stored baseline snapshots remain completely intact and immutable.
3. `normalizer` and `diff_engine` compare exact hashes and whitespace-folded text against stored snapshots.
   - _If unchanged (or differing only in whitespace/formatting)_: Status is set to `unchanged`. Model execution is skipped entirely, and the existing snapshot ID is reused without creating duplicate snapshots or false change reports.
   - _If a genuine diff occurs_: Prior snapshots remain permanently saved in `snapshots`, a new immutable snapshot is saved under a new ID, and `diff_engine` calculates separate paragraph/line additions, removals, and modifications using sequence diffing.
4. `gemma` explains the legal implications of the bounded changes and updates the latest risk score/findings.
5. `validator` verifies quotes against the respective old/new snapshots.
6. Frontend groups each change event into chronological Diff Change Reports (`#1`, `#2`, ...) under `Diffs (N)`, splits coarse legacy change blocks into separate inline diffs, displays explicit non-fabricated notices if an older historical snapshot (`v1`/`v2`) is absent from storage, and lets users inspect any permanent historical snapshot (`v1`, `v2`, ...) from `Source Text` or `Log`.

---

## 4. 4-Tier Hybrid Policy Ingestion & Provenance Architecture

```
                                 [ Incoming Request ]
                                          │
                                 ┌────────┴────────┐
                                 │   SSRF Guard    │──(Private/Metadata IP)──> [ HTTP 400 Bad Request ]
                                 └────────┬────────┘
                                          │ (Public Safe IP)
                                          ▼
                         ┌────────────────┴────────────────┐
                         │ Legal Endpoint & Site Discovery │──(Non-Legal / Mismatch)──> [ HTTP 400 + ≤4 Suggestions ]
                         └────────────────┬────────────────┘
                                          │ (Recognized Legal URL)
                                          ▼
                                 ┌─────────────────┐
                       ┌─────────┤ Raw Text Paste? ├─────────┐
                       │ (Yes)   └─────────────────┘   (No)  │
                       ▼                                     ▼
             ┌───────────────────┐                 ┌───────────────────┐
             │      Tier 3       │                 │      Tier 1       │
             │   User-Provided   │                 │ Live Fetch / Nest │
             │   Text Ingestion  │                 │   & SPA Extract   │
             │ (Length bounds &  │                 └─────────┬─────────┘
             │  Deduplication)   │                           │
             └─────────┬─────────┘                (Firewall Block / No 200 Legal Doc)
                       │                                     ▼
                       │                           ┌───────────────────┐
                       │                           │      Tier 2       │
                       │                           │  Wayback Machine  │
                       │                           │  Archive Fallback │
                       │                           └─────────┬─────────┘
                       │                                     │
                       │                           (Archive Unavailable)
                       │                                     ▼
                       │                           ┌───────────────────┐
                       │                           │      Tier 4       │
                       │                           │ Baseline Database │
                       │                           │   Cached Lookup   │
                       │                           └─────────┬─────────┘
                       │                                     │
                       └──────────────────┬──────────────────┘
                                          ▼
                             ┌─────────────────────────┐
                             │    Provenance Stamped   │
                             │ (live / archive / user) │
                             └────────────┬────────────┘
                                          ▼
                             ┌─────────────────────────┐
                             │ Normalizer & Hash Match │
                             └─────────────────────────┘
```

### 4.1 Anti-Spam Bounds & Canonical Deduplication

1. **Character Length Bounds (Universal Web Standards)**:
   - **Policy URL**: Maximum 2,048 characters (aligned with RFC 7230 and cross-browser URL limits).
   - **Document Title**: Maximum 200 characters (accommodating descriptive legal titles while preventing payload inflation). Auto-derived from the URL domain and path if omitted.
   - **Text Body**: Minimum 100 characters (ensuring substantive legal prose for evaluation) and maximum 500,000 characters (~100,000 words, protecting server memory).
2. **Canonical URL Deduplication Guard**:
   - To prevent evasion or duplication of system-maintained agreements, user paste submissions are verified against the system repository using canonicalized URLs.
   - Normalization resolves trailing slashes, root slashes, protocol schemes (`http`/`https`), default ports (`:80`/`:443`), `www.` prefixes, query parameters (`?utm=...`), hash fragments (`#tos`), and case differences. Duplicate submissions return HTTP 400 Bad Request.
3. **Dashboard Segmentation**:
   - Monitored agreements are cleanly partitioned into "System Maintained" and "User Maintained" segmented tabs with independent counters and responsive desktop/mobile layouts.

### 4.2 Provenance Tracking Guarantees

| Provenance Key | Trigger Condition | UI Representation | Audit Guarantee |
| :--- | :--- | :--- | :--- |
| `live` | Direct successful live HTTP fetch & DOM/SPA extraction | Standard verified status | Fully autonomous, independently verified live crawl. |
| `archive` | Live site blocked by origin firewall; fetched via Wayback Machine | Blue `Public Web Archive Record` notice & timestamp banner | Verified public historical record from the Internet Archive; independent of datacenter IP blocks. |
| `user_pasted` | Direct user text submission via "Paste Text" mode | Segmented `User Maintained` tab & amber disclaimer notice banner | Explicitly flags that findings reflect user-submitted text and may not represent the complete official agreement. |
| `cached_fallback`| Both live site and archive unavailable; database fallback | Gray fallback note | Historical baseline snapshot preserved without destructive overwrites. |
