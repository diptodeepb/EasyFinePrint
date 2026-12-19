# EasyFinePrint Frontend

The client-side single page application (SPA) for **EasyFinePrint: Public Legal Agreements Auditor**, built with React 19, Vite 8, and Tailwind CSS v4.

---

## 🎨 UI & Design Principles

- **Minimalist Dark Aesthetic**: Deep zinc palette (`#09090b` base, `#121215` panel, `#27272a` borders) with crisp typography and subtle micro-interactions.
- **Custom Themed Scrollbars**: Native-styled dark scrollbars (`#27272a` thumb on `#09090b` track) configured across WebKit (Chrome, Safari, Edge, Android/iOS) and Firefox without layout shift.
- **Mobile-First Responsive Layouts**:
  - **Tracked Policies 2x2 Grid**: Monitored policies display in a 2x2 grid with final odd cards centered between the columns.
  - **Pagination (8 per page)**: Displays 8 policies per page (`PAGE_SIZE = 8`) with sliding-window page controls and persistent scroll position on pagination clicks.
  - **4-Tab Segmented Navigation**: Main policy detail tabs (`Clauses`, `Diffs`, `Log`, `Source Text`) adapt to a 4-column equal-width grid on mobile, eliminating horizontal scrolling.
  - **Automatic Route Scroll Restoration**: Navigating between routes (`/`, `/features`, `/terms`, `/privacy`, `/policies/:id`) automatically scrolls to top `(0, 0)`.
  - **In-Place Validation Dismissal**: Input error banners feature interactive dismiss controls.

---

## 🧭 Routes & Pages

| Route | Component | Description |
|---|---|---|
| `/` | `Home.jsx` | Hero search, URL ingestion form, quick samples, highlighted features, and tracked policies grid/table. |
| `/policies/:id` | `PolicyDetail.jsx` | Full policy inspection: risk metrics card, verbatim findings, newest-first Diff Change Reports (4 per page, `#1`, `#2`, ...) with side-by-side (desktop) / unified (mobile) Myers diffs and `View full source` toggle, permanent snapshot selector (`v1`, `v2`, ...), version log, and raw source text. |
| `/features` | `Features.jsx` | Human-readable platform overview covering clause risk auditing, deterministic diffs, permanent snapshot tracking, SSRF/OWASP security, and a disclaimer footnote for technical guarantees. |
| `/terms` | `TermsOfUse.jsx` | Self-hosted Terms of Use with inline analyze button and canonical policy verification. |
| `/privacy` | `PolicyDoc.jsx` | Self-hosted Privacy Policy with telemetry redaction and direct auditor analysis. |

---

## 🧩 Key Components

- **`UrlForm.jsx`**: Public URL input with format validation, dismissible alert banners, elapsed progress timer, prominent `OR` **Lookup by company name** button directly beneath the URL bar, quick samples (`GitHub Terms`, `Discord Terms`, `Spotify Terms`, `Google Privacy`), and a subtle parenthesized privacy note.
- **`DiscoveryModal.jsx`**: Zero-cost company legal URL lookup dialog backed by authoritative directory matching and SSRF-safe direct website inspection.
- **`DiffViewer.jsx`**: Myers diffing viewer (`src/lib/textDiff.js`) rendered inside each Diff Change Report (`#1`, `#2`, ...), displaying one chronological diff at a time when `View full source` is unchecked with in-place `Previous` / `View more` / `Back to first` pagination (scrolling smoothly to the active top or bottom nav bar depending on which control was clicked), word/character-level inline highlights (emerald additions, rose removals), desktop `Side by side` / `Unified` toggle, mobile unified layout, and unchanged continuous `View full source` comparison.
- **`FindingCard.jsx`**: Clause risk findings with risk level pills, category badges, impact descriptions, and verbatim source quotation verification.
- **`VersionHistory.jsx`**: Chronological event timeline showing content hashes, check statuses, and snapshot transitions across revisions.
- **`ScrollToTop.jsx`**: Router listener that resets window and document scroll position on route transitions.
- **`BackToTop.jsx`**: Floating smooth-scroll button displayed when scrolled down long agreements.
- **`Header.jsx` & `Footer.jsx`**: Minimal navigation bar with status indicator and comprehensive legal/architecture footer.

---

## 🚀 Development & Build

### Install Dependencies
```bash
npm install
```

### Run Development Server
```bash
npm run dev
```
Starts Vite dev server at [http://localhost:5173](http://localhost:5173) with instantaneous Hot Module Replacement (HMR).

### Production Build
```bash
npm run build
```
Builds optimized production assets to `dist/`.

### Preview Production Build
```bash
npm run preview
```
Previews the production build locally.

### Lint & Unit Tests
```bash
npm run lint
npm test
```
Runs `oxlint` and the Node.js unit test suite in `tests/` (`diffScroll.test.js`, `policiesCache.test.js`, `safeUrl.test.js`, `scrollLock.test.js`, `textDiff.test.js`).
