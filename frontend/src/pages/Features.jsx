import React from "react";
import { Link } from "react-router-dom";
import {
  Scale,
  FileCheck,
  GitCompare,
  Search,
  ShieldCheck,
  Zap,
  ChevronRight,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Layers,
  Globe,
  Archive,
  FileText,
  Database,
} from "lucide-react";

export default function Features() {
  return (
    <div className="max-w-5xl mx-auto px-3.5 sm:px-6 py-6 sm:py-12 space-y-8 sm:space-y-10 font-sans">
      {/* Navigation Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-2 text-xs font-mono text-[#78716c] dark:text-zinc-500"
      >
        <Link to="/" className="hover:text-[#1c1917] dark:hover:text-white transition-colors">
          Dashboard
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-[#bfb4a0] dark:text-zinc-700" />
        <span className="text-[#1c1917] dark:text-zinc-300">Features</span>
      </nav>

      {/* Header */}
      <header className="space-y-3 border-b border-[#d5cbba] dark:border-zinc-800/80 pb-6">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#f5eedf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] text-[10px] sm:text-[11px] font-mono text-[#5c5549] dark:text-zinc-400 badge-3d">
          <Layers className="w-3.5 h-3.5 text-[#5c5549] dark:text-zinc-400 shrink-0" />
          <span>How EasyFinePrint Works</span>
        </div>
        <h1 className="text-xl sm:text-3xl md:text-4xl font-semibold tracking-tight text-[#1c1917] dark:text-zinc-100">
          Features &amp; Technical Guarantees
          <a
            href="#technical-guarantees-note"
            aria-label="See technical guarantees disclaimer"
            className="text-rose-600 dark:text-rose-400 align-super text-sm sm:text-base ml-0.5 hover:opacity-80 transition-opacity"
          >
            *
          </a>
        </h1>
        <p className="text-xs sm:text-sm md:text-base text-[#5c5549] dark:text-zinc-400 max-w-3xl leading-relaxed">
          EasyFinePrint watches Terms of Service and Privacy Policies for risky clauses
          and silent edits. Every finding is backed by exact quotes from the document itself,
          and every revision is tracked word by word.
        </p>
      </header>

      {/* Primary Highlighted Features Grid */}
      <section className="space-y-3.5 sm:space-y-4">
        <div>
          <h2 className="text-sm sm:text-base md:text-lg font-semibold text-[#1c1917] dark:text-zinc-200 tracking-tight flex items-center gap-2">
            <span>Core Capabilities</span>
          </h2>
          <p className="text-xs text-[#5c5549] dark:text-zinc-500">
            What EasyFinePrint checks and how every result is verified
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Feature 1: Clause Risk Auditing */}
          <div className="rounded-xl p-4 sm:p-5 bg-[#f5eedf] dark:bg-[#121215] card-3d-interactive flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#e5ddcf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] flex items-center justify-center text-[#1c1917] dark:text-zinc-200 shrink-0 badge-3d">
                  <Scale className="w-4 h-4 text-[#5c5549] dark:text-zinc-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                    Clause Risk Auditing
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[#78716c] dark:text-zinc-500 font-mono mt-0.5">
                    Severity-weighted scoring
                  </p>
                </div>
              </div>
              <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed">
                Scans terms and privacy policies for clauses that affect user rights, such as
                forced arbitration, class-action waivers, unilateral rule changes, broad data
                sharing, and liability caps, and scores overall risk from 0 to 100.
              </p>
            </div>

            <ul className="space-y-2 sm:space-y-1.5 pt-3 border-t border-[#d5cbba]/60 dark:border-zinc-800/60 text-[11px] font-mono text-[#5c5549] dark:text-zinc-400">
              <li className="flex items-center gap-2 leading-tight">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#78716c] dark:text-zinc-500 shrink-0" />
                <span>Arbitration &amp; Jury Waivers</span>
              </li>
              <li className="flex items-center gap-2 leading-tight">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#78716c] dark:text-zinc-500 shrink-0" />
                <span>Unilateral Policy Changes</span>
              </li>
              <li className="flex items-center gap-2 leading-tight">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#78716c] dark:text-zinc-500 shrink-0" />
                <span>Broad Data Sharing</span>
              </li>
            </ul>
          </div>

          {/* Feature 2: Verbatim Source Citations */}
          <div className="rounded-xl p-4 sm:p-5 bg-[#f5eedf] dark:bg-[#121215] card-3d-interactive flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#e5ddcf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] flex items-center justify-center text-[#1c1917] dark:text-zinc-200 shrink-0 badge-3d">
                  <FileCheck className="w-4 h-4 text-[#5c5549] dark:text-zinc-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                    Verbatim Source Citations
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[#78716c] dark:text-zinc-500 font-mono mt-0.5">
                    Every finding tied to exact text
                  </p>
                </div>
              </div>
              <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed">
                Every flagged issue must include an exact quote from the policy. Before anything
                reaches the UI, the server checks each quote against the saved snapshot and
                drops any claim that doesn&apos;t exist in the text.
              </p>
            </div>

            <ul className="space-y-2 sm:space-y-1.5 pt-3 border-t border-[#d5cbba]/60 dark:border-zinc-800/60 text-[11px] font-mono text-[#5c5549] dark:text-zinc-400">
              <li className="flex items-center gap-2 leading-tight">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#78716c] dark:text-zinc-500 shrink-0" />
                <span>Exact Quote Verification</span>
              </li>
              <li className="flex items-center gap-2 leading-tight">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#78716c] dark:text-zinc-500 shrink-0" />
                <span>Expandable Source Excerpts</span>
              </li>
              <li className="flex items-center gap-2 leading-tight">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#78716c] dark:text-zinc-500 shrink-0" />
                <span>Unsupported Claims Dropped</span>
              </li>
            </ul>
          </div>

          {/* Feature 3: Revision & Change Tracking */}
          <div className="rounded-xl p-4 sm:p-5 bg-[#f5eedf] dark:bg-[#121215] card-3d-interactive flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#e5ddcf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] flex items-center justify-center text-[#1c1917] dark:text-zinc-200 shrink-0 badge-3d">
                  <GitCompare className="w-4 h-4 text-[#5c5549] dark:text-zinc-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                    Revision &amp; Change Tracking
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[#78716c] dark:text-zinc-500 font-mono mt-0.5">
                    Deterministic Myers diffing
                  </p>
                </div>
              </div>
              <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed">
                Keeps immutable snapshots of each policy over time. When a policy changes,
                you can review separate change blocks or switch to a full-source view with
                word-and-character highlights and plain-English summaries.
              </p>
            </div>

            <ul className="space-y-2 sm:space-y-1.5 pt-3 border-t border-[#d5cbba]/60 dark:border-zinc-800/60 text-[11px] font-mono text-[#5c5549] dark:text-zinc-400">
              <li className="flex items-center gap-2 leading-tight">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#78716c] dark:text-zinc-500 shrink-0" />
                <span>Word &amp; Character Highlights</span>
              </li>
              <li className="flex items-center gap-2 leading-tight">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#78716c] dark:text-zinc-500 shrink-0" />
                <span>Side-by-Side &amp; Unified Views</span>
              </li>
              <li className="flex items-center gap-2 leading-tight">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#78716c] dark:text-zinc-500 shrink-0" />
                <span>Plain-English Change Summaries</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 4-Tier Ingestion & Fallback Pipeline */}
      <section className="space-y-3.5 sm:space-y-4 pt-2 sm:pt-4">
        <div>
          <h2 className="text-sm sm:text-base md:text-lg font-semibold text-[#1c1917] dark:text-zinc-200 tracking-tight flex items-center gap-2">
            <span>4-Tier Policy Retrieval</span>
          </h2>
          <p className="text-xs text-[#5c5549] dark:text-zinc-500">
            How EasyFinePrint fetches agreements even when websites block automated scrapers
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Tier 1 */}
          <div className="rounded-xl p-4 sm:p-5 bg-[#f5eedf] dark:bg-[#121215] card-3d-interactive space-y-3">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#e5ddcf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] flex items-center justify-center text-[#1c1917] dark:text-zinc-300 shrink-0 badge-3d">
                <Globe className="w-4 h-4 text-[#5c5549] dark:text-zinc-300" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                  Tier 1: Live Fetch &amp; SPA Hydration
                </h3>
                <span className="text-[11px] font-mono text-[#78716c] dark:text-zinc-500 block">
                  Direct HTTP &amp; client state extraction
                </span>
              </div>
            </div>
            <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed">
              Fetches the page directly while running SSRF checks on every redirect. Extracts
              readable text from standard HTML pages as well as client-rendered apps using
              Next.js <code className="font-mono">__NEXT_DATA__</code>, Redux, or Vue state.
            </p>
          </div>

          {/* Tier 2 */}
          <div className="rounded-xl p-4 sm:p-5 bg-[#f5eedf] dark:bg-[#121215] card-3d-interactive space-y-3">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#e5ddcf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] flex items-center justify-center text-[#1c1917] dark:text-zinc-300 shrink-0 badge-3d">
                <Archive className="w-4 h-4 text-[#5c5549] dark:text-zinc-300" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                  Tier 2: Wayback Machine Fallback
                </h3>
                <span className="text-[11px] font-mono text-[#78716c] dark:text-zinc-500 block">
                  Public Internet Archive lookup
                </span>
              </div>
            </div>
            <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed">
              If a site blocks live requests with a 403, 429, or bot check (&lt;100 characters),
              EasyFinePrint looks up the newest public snapshot on the Internet Archive and strips
              out archive toolbars before analyzing.
            </p>
          </div>

          {/* Tier 3 */}
          <div className="rounded-xl p-4 sm:p-5 bg-[#f5eedf] dark:bg-[#121215] card-3d-interactive space-y-3">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#e5ddcf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] flex items-center justify-center text-[#1c1917] dark:text-zinc-300 shrink-0 badge-3d">
                <FileText className="w-4 h-4 text-[#5c5549] dark:text-zinc-300" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                  Tier 3: Manual Text Paste
                </h3>
                <span className="text-[11px] font-mono text-[#78716c] dark:text-zinc-500 block">
                  Direct submission with provenance tags
                </span>
              </div>
            </div>
            <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed">
              Lets you paste policy text directly for pages behind logins or strict firewalls.
              Enforces size bounds (URL ≤2,048 chars, title ≤200 chars, body ≤500,000 chars),
              prevents duplicate system records, and marks the entry as user-provided.
            </p>
          </div>

          {/* Tier 4 */}
          <div className="rounded-xl p-4 sm:p-5 bg-[#f5eedf] dark:bg-[#121215] card-3d-interactive space-y-3">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#e5ddcf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] flex items-center justify-center text-[#1c1917] dark:text-zinc-300 shrink-0 badge-3d">
                <Database className="w-4 h-4 text-[#5c5549] dark:text-zinc-300" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                  Tier 4: Baseline Snapshot Cache
                </h3>
                <span className="text-[11px] font-mono text-[#78716c] dark:text-zinc-500 block">
                  Safe fallback during site downtime
                </span>
              </div>
            </div>
            <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed">
              If both live fetching and archive lookups fail during a check, your last verified
              snapshot stays untouched, so temporary outages never overwrite history or trigger
              false diffs.
            </p>
          </div>
        </div>
      </section>

      {/* Deep Architecture Grid */}
      <section className="space-y-3.5 sm:space-y-4 pt-2 sm:pt-4">
        <div>
          <h2 className="text-sm sm:text-base md:text-lg font-semibold text-[#1c1917] dark:text-zinc-200 tracking-tight flex items-center gap-2">
            <span>Under the Hood</span>
          </h2>
          <p className="text-xs text-[#5c5549] dark:text-zinc-500">
            AI inference, security controls, discovery, and extraction internals
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card 1: Cloudflare Workers AI */}
          <div className="rounded-xl p-4 sm:p-5 bg-[#f5eedf] dark:bg-[#121215] card-3d-interactive space-y-3">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#e5ddcf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] flex items-center justify-center text-[#1c1917] dark:text-zinc-300 shrink-0 badge-3d">
                <Cpu className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                  Single-Pass Gemma 4 Inference
                </h3>
                <span className="text-[11px] font-mono text-[#78716c] dark:text-zinc-500 block">
                  Cloudflare Workers AI with rule-based fallback
                </span>
              </div>
            </div>
            <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed">
              Evaluates policies in one pass using Google Gemma 4 (26B) to extract clause
              categories, severity, plain-English explanations, and verbatim quotes. If AI
              credentials aren&apos;t configured or hit rate limits, deterministic hashing and
              diffing continue without interruption.
            </p>
          </div>

          {/* Card 2: OWASP Top 10 & SSRF Security */}
          <div className="rounded-xl p-4 sm:p-5 bg-[#f5eedf] dark:bg-[#121215] card-3d-interactive space-y-3">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#e5ddcf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] flex items-center justify-center text-[#1c1917] dark:text-zinc-300 shrink-0 badge-3d">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                  OWASP Top 10 &amp; API Hardening
                </h3>
                <span className="text-[11px] font-mono text-[#78716c] dark:text-zinc-500 block">
                  SSRF, XSS, CSP &amp; rate-limit protections
                </span>
              </div>
            </div>
            <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed">
              Follows OWASP Top 10 (2025) and API Security Top 10 (2023) guidelines: hop-by-hop
              SSRF checks blocking private, metadata, and IPv6-tunneled addresses, strict Content
              Security Policy, URL sanitization, sliding-window rate limits, body size caps, and
              anonymized audit logs.
            </p>
          </div>

          {/* Card 3: Zero-Dependency Company Discovery */}
          <div className="rounded-xl p-4 sm:p-5 bg-[#f5eedf] dark:bg-[#121215] card-3d-interactive space-y-3">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#e5ddcf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] flex items-center justify-center text-[#1c1917] dark:text-zinc-300 shrink-0 badge-3d">
                <Search className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                  Company Policy Discovery
                </h3>
                <span className="text-[11px] font-mono text-[#78716c] dark:text-zinc-500 block">
                  438+ curated services with live site fallback
                </span>
              </div>
            </div>
            <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed">
              Searches a built-in directory of 438+ platforms (covering AI tools, cloud providers,
              developer tools, streaming, fintech, and VPNs) without external API keys. For unlisted
              companies, it safely checks common legal routes and homepage footer links.
            </p>
          </div>

          {/* Card 4: SPA Hydration & State Scraping */}
          <div className="rounded-xl p-4 sm:p-5 bg-[#f5eedf] dark:bg-[#121215] card-3d-interactive space-y-3">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#e5ddcf] dark:bg-zinc-900 border border-[#b5a994] dark:border-[var(--edge-card)] flex items-center justify-center text-[#1c1917] dark:text-zinc-300 shrink-0 badge-3d">
                <Zap className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                  Client Hydration &amp; Sandboxed VM
                </h3>
                <span className="text-[11px] font-mono text-[#78716c] dark:text-zinc-500 block">
                  Next.js, Redux &amp; isolated Node.js evaluation
                </span>
              </div>
            </div>
            <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed">
              Reads both traditional web pages and JavaScript-heavy SPAs (React, Next.js, Redux,
              Vue) by inspecting client hydration payloads or running page scripts inside a
              locked-down Node.js VM with code generation disabled and environment secrets stripped.
            </p>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="rounded-xl p-5 sm:p-8 bg-[#f5eedf] dark:bg-zinc-950 card-3d text-center space-y-3.5 sm:space-y-4">
        <h2 className="text-base sm:text-xl font-semibold text-[#1c1917] dark:text-zinc-100">
          Want to check a policy?
        </h2>
        <p className="text-xs sm:text-sm text-[#5c5549] dark:text-zinc-400 max-w-xl mx-auto leading-relaxed">
          Paste any public Terms of Use or Privacy Policy URL on the dashboard, or pick
          from over 438+ verified platforms in the directory.
        </p>
        <div className="pt-2 flex justify-center">
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#1c1917] hover:bg-[#292524] active:bg-black text-[#faf5ec] dark:bg-zinc-100 dark:hover:bg-white dark:active:bg-zinc-200 dark:text-zinc-950 font-medium text-xs font-mono min-h-[44px] border border-[#1c1917] dark:border-zinc-300 btn-3d-primary"
          >
            <span>Go to Dashboard</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {/* Footnote Disclaimer */}
      <p
        id="technical-guarantees-note"
        className="text-[10px] sm:text-[11px] font-mono text-[#78716c] dark:text-zinc-500 text-center max-w-2xl mx-auto leading-relaxed pt-1"
      >
        <span className="text-rose-600 dark:text-rose-400 font-semibold mr-1">*</span>
        &ldquo;Technical guarantees&rdquo; describe how the software checks quotes, hashes, and diffs, not
        legal advice, uptime commitments, or an error-free warranty. All findings and scores are
        informational only.
      </p>
    </div>
  );
}
