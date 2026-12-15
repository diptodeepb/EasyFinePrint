import React from "react";
import { Link } from "react-router-dom";
import {
  Scale,
  FileCheck,
  GitCompare,
  Search,
  ShieldCheck,
  Shield,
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
    <div className="max-w-5xl mx-auto px-2.5 sm:px-6 py-6 sm:py-12 space-y-8 sm:space-y-10 font-sans">
      {/* Navigation Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-2 text-xs font-mono text-[#292524] dark:text-zinc-200"
      >
        <Link
          to="/"
          className="hover:text-[#1c1917] dark:hover:text-white transition-colors"
        >
          Dashboard
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-[#5c5549] dark:text-zinc-400" />
        <span className="text-black dark:text-zinc-100">Features</span>
      </nav>

      {/* Header */}
      <header className="space-y-3 border-b border-[#d5cbba] dark:border-zinc-700 pb-6">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#1c1917] dark:bg-zinc-950 border border-[#1c1917] dark:border-black text-[10px] sm:text-[11px] font-mono text-[#faf5ec] dark:text-[#faf5ec] badge-3d">
          <Layers className="w-3.5 h-3.5 text-[#faf5ec] dark:text-[#faf5ec] shrink-0" />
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
        <p className="text-xs sm:text-sm md:text-base text-[#1c1917] dark:text-zinc-200 max-w-3xl leading-relaxed">
          EasyFinePrint watches Terms of Service and Privacy Policies for risky
          clauses and silent edits. Every finding is backed by exact quotes from
          the document itself, and every revision is tracked word by word.
        </p>
      </header>

      {/* Core Highlights Grid (4 cards: 2x2 square grid on mobile, full 2x2 on PC) */}
      <section className="space-y-3.5 sm:space-y-4">
        <div>
          <h2 className="text-sm sm:text-base md:text-lg font-semibold text-black dark:text-zinc-100 tracking-tight flex items-center gap-2">
            <span>Core Highlights</span>
          </h2>
          <p className="text-xs text-[#1c1917] dark:text-zinc-200">
            What EasyFinePrint checks, protects, and guarantees
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
          {/* Highlight 1: Open Access & Privacy */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-between gap-1 sm:gap-4 min-w-0">
            <div className="space-y-1.5 sm:space-y-3 min-w-0">
              <div className="flex items-start gap-1.5 sm:gap-3">
                <div className="w-5 h-5 sm:w-9 sm:h-9 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                  <Shield className="w-3 h-3 sm:w-4 sm:h-4 text-[#5c5549] dark:text-[#1c1917]" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                    Open Access &amp; Privacy
                  </h3>
                  <p className="text-[8px] sm:text-xs text-[#78716c] dark:text-[#5c5549] font-mono mt-0.5 leading-[1.15] sm:leading-normal break-words">
                    <span className="sm:hidden">No sign-up or tracking</span>
                    <span className="hidden sm:inline">
                      No sign-up or personal data stored
                    </span>
                  </p>
                </div>
              </div>
              <p className="sm:hidden text-[10px] text-[#5c5549] dark:text-[#443e35] leading-[1.3] break-words">
                Run instant policy audits with zero accounts or paywalls. Free
                under Apache 2.0, with zero personal data stored.
              </p>
              <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
                Run instant policy audits with zero sign-up, accounts, or
                paywalls. Built as free and open-source software under the
                Apache 2.0 License, processing public agreements statelessly
                without storing personal data.
              </p>
            </div>

            <ul className="space-y-0.5 sm:space-y-1.5 pt-1.5 sm:pt-3 border-t border-[#d5cbba]/60 dark:border-[#d5cbba] text-[8.5px] sm:text-[11px] font-mono text-[#5c5549] dark:text-[#443e35]">
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span className="sm:hidden">No Sign-Up &amp; Instant</span>
                <span className="hidden sm:inline">
                  No Sign-Up &amp; Instant Audits
                </span>
              </li>
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span className="sm:hidden">Zero Personal Data</span>
                <span className="hidden sm:inline">
                  Zero Personal Data Stored
                </span>
              </li>
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span className="sm:hidden">Free &amp; Open Source</span>
                <span className="hidden sm:inline">
                  Free &amp; Open Source (Apache 2.0)
                </span>
              </li>
            </ul>
          </div>

          {/* Highlight 2: Clause Risk Auditing */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-between gap-1 sm:gap-4 min-w-0">
            <div className="space-y-1.5 sm:space-y-3 min-w-0">
              <div className="flex items-start gap-1.5 sm:gap-3">
                <div className="w-5 h-5 sm:w-9 sm:h-9 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                  <Scale className="w-3 h-3 sm:w-4 sm:h-4 text-[#5c5549] dark:text-[#1c1917]" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                    Clause Risk Auditing
                  </h3>
                  <p className="text-[8px] sm:text-xs text-[#78716c] dark:text-[#5c5549] font-mono mt-0.5 leading-[1.15] sm:leading-normal break-words">
                    <span className="sm:hidden">Weighted risk scoring</span>
                    <span className="hidden sm:inline">
                      Severity-weighted scoring
                    </span>
                  </p>
                </div>
              </div>
              <p className="sm:hidden text-[10px] text-[#5c5549] dark:text-[#443e35] leading-[1.3] break-words">
                Scans terms for forced arbitration, class waivers, unilateral
                rule edits, and data sharing, scoring overall risk 0-100.
              </p>
              <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
                Scans terms and privacy policies for clauses that affect user
                rights, such as forced arbitration, class-action waivers,
                unilateral rule changes, broad data sharing, and liability caps,
                and scores overall risk from 0 to 100.
              </p>
            </div>

            <ul className="space-y-0.5 sm:space-y-1.5 pt-1.5 sm:pt-3 border-t border-[#d5cbba]/60 dark:border-[#d5cbba] text-[8.5px] sm:text-[11px] font-mono text-[#5c5549] dark:text-[#443e35]">
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span className="sm:hidden">Arbitration &amp; Waivers</span>
                <span className="hidden sm:inline">
                  Arbitration &amp; Jury Waivers
                </span>
              </li>
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span className="sm:hidden">Unilateral Changes</span>
                <span className="hidden sm:inline">
                  Unilateral Policy Changes
                </span>
              </li>
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span>Broad Data Sharing</span>
              </li>
            </ul>
          </div>

          {/* Highlight 3: Verbatim Source Citations */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-between gap-1 sm:gap-4 min-w-0">
            <div className="space-y-1.5 sm:space-y-3 min-w-0">
              <div className="flex items-start gap-1.5 sm:gap-3">
                <div className="w-5 h-5 sm:w-9 sm:h-9 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                  <FileCheck className="w-3 h-3 sm:w-4 sm:h-4 text-[#5c5549] dark:text-[#1c1917]" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                    Verbatim Source Citations
                  </h3>
                  <p className="text-[8px] sm:text-xs text-[#78716c] dark:text-[#5c5549] font-mono mt-0.5 leading-[1.15] sm:leading-normal break-words">
                    <span className="sm:hidden">Tied to exact text</span>
                    <span className="hidden sm:inline">
                      Every finding tied to exact text
                    </span>
                  </p>
                </div>
              </div>
              <p className="sm:hidden text-[10px] text-[#5c5549] dark:text-[#443e35] leading-[1.3] break-words">
                Every flagged issue includes an exact quote checked against the
                saved snapshot, dropping unsupported claims.
              </p>
              <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
                Every flagged issue must include an exact quote from the policy.
                Before anything reaches the UI, the server checks each quote
                against the saved snapshot and drops any claim that doesn&apos;t
                exist in the text.
              </p>
            </div>

            <ul className="space-y-0.5 sm:space-y-1.5 pt-1.5 sm:pt-3 border-t border-[#d5cbba]/60 dark:border-[#d5cbba] text-[8.5px] sm:text-[11px] font-mono text-[#5c5549] dark:text-[#443e35]">
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span>Exact Quote Verification</span>
              </li>
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span className="sm:hidden">Expandable Excerpts</span>
                <span className="hidden sm:inline">
                  Expandable Source Excerpts
                </span>
              </li>
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span className="sm:hidden">No Unverified Claims</span>
                <span className="hidden sm:inline">
                  Unsupported Claims Dropped
                </span>
              </li>
            </ul>
          </div>

          {/* Highlight 4: Revision & Change Tracking */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-between gap-1 sm:gap-4 min-w-0">
            <div className="space-y-1.5 sm:space-y-3 min-w-0">
              <div className="flex items-start gap-1.5 sm:gap-3">
                <div className="w-5 h-5 sm:w-9 sm:h-9 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                  <GitCompare className="w-3 h-3 sm:w-4 sm:h-4 text-[#5c5549] dark:text-[#1c1917]" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                    Revision &amp; Change Tracking
                  </h3>
                  <p className="text-[8px] sm:text-xs text-[#78716c] dark:text-[#5c5549] font-mono mt-0.5 leading-[1.15] sm:leading-normal break-words">
                    <span className="sm:hidden">Myers word-level diff</span>
                    <span className="hidden sm:inline">
                      Deterministic Myers diffing
                    </span>
                  </p>
                </div>
              </div>
              <p className="sm:hidden text-[10px] text-[#5c5549] dark:text-[#443e35] leading-[1.3] break-words">
                Keeps immutable snapshots over time, showing word-and-char edits
                in split or unified views with summaries.
              </p>
              <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
                Keeps immutable snapshots of each policy over time. When a
                policy changes, you can review separate change blocks or switch
                to a full-source view with word-and-character highlights and
                plain-English summaries.
              </p>
            </div>

            <ul className="space-y-0.5 sm:space-y-1.5 pt-1.5 sm:pt-3 border-t border-[#d5cbba]/60 dark:border-[#d5cbba] text-[8.5px] sm:text-[11px] font-mono text-[#5c5549] dark:text-[#443e35]">
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span className="sm:hidden">Word &amp; Char Highlights</span>
                <span className="hidden sm:inline">
                  Word &amp; Character Highlights
                </span>
              </li>
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span className="sm:hidden">Split &amp; Unified Views</span>
                <span className="hidden sm:inline">
                  Side-by-Side &amp; Unified Views
                </span>
              </li>
              <li className="flex items-center gap-1 sm:gap-2 leading-tight">
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-[#78716c] dark:text-[#5c5549] shrink-0" />
                <span className="sm:hidden">Plain-English Summaries</span>
                <span className="hidden sm:inline">
                  Plain-English Change Summaries
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 4-Tier Ingestion & Fallback Pipeline (2x2 square grid on mobile, full 2x2 on PC) */}
      <section className="space-y-3.5 sm:space-y-4 pt-2 sm:pt-4">
        <div>
          <h2 className="text-sm sm:text-base md:text-lg font-semibold text-black dark:text-zinc-100 tracking-tight flex items-center gap-2">
            <span>4-Tier Policy Retrieval</span>
          </h2>
          <p className="text-xs text-[#1c1917] dark:text-zinc-200">
            How EasyFinePrint fetches agreements even when websites block
            automated scrapers
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
          {/* Tier 1 */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-start space-y-2 sm:space-y-3 min-w-0">
            <div className="flex items-start sm:items-center gap-1.5 sm:gap-3">
              <div className="w-5 h-5 sm:w-8 sm:h-8 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                <Globe className="w-3 h-3 sm:w-4 sm:h-4 text-[#5c5549] dark:text-[#1c1917]" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                  Tier 1: Live Fetch &amp; SPA Hydration
                </h3>
                <span className="text-[8px] sm:text-[11px] font-mono text-[#78716c] dark:text-[#5c5549] block leading-[1.15] sm:leading-normal mt-0.5 sm:mt-0 break-words">
                  <span className="sm:hidden">Direct HTTP &amp; SPA state</span>
                  <span className="hidden sm:inline">
                    Direct HTTP &amp; client state extraction
                  </span>
                </span>
              </div>
            </div>
            <p className="sm:hidden text-[10.5px] text-[#5c5549] dark:text-[#443e35] leading-[1.36] break-words">
              Verifies legal endpoints (including nested legal directories) and
              rejects non-legal pages. Extracts HTML and Next.js{" "}
              <code className="font-mono">__NEXT_DATA__</code>, Redux, or Vue
              state with hop-by-hop SSRF checks.
            </p>
            <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
              Validates legal document endpoints, resolves nested legal
              directories, and rejects non-legal pages with clickable{" "}
              <code className="font-mono">Did you mean?</code> suggestions.
              Extracts HTML plus Next.js{" "}
              <code className="font-mono">__NEXT_DATA__</code>, Redux, or Vue
              state with SSRF checks.
            </p>
          </div>

          {/* Tier 2 */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-start space-y-2 sm:space-y-3 min-w-0">
            <div className="flex items-start sm:items-center gap-1.5 sm:gap-3">
              <div className="w-5 h-5 sm:w-8 sm:h-8 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                <Archive className="w-3 h-3 sm:w-4 sm:h-4 text-[#5c5549] dark:text-[#1c1917]" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                  Tier 2: Wayback Machine Fallback
                </h3>
                <span className="text-[8px] sm:text-[11px] font-mono text-[#78716c] dark:text-[#5c5549] block leading-[1.15] sm:leading-normal mt-0.5 sm:mt-0 break-words">
                  <span className="sm:hidden">Internet Archive lookup</span>
                  <span className="hidden sm:inline">
                    Public Internet Archive lookup
                  </span>
                </span>
              </div>
            </div>
            <p className="sm:hidden text-[10.5px] text-[#5c5549] dark:text-[#443e35] leading-[1.36] break-words">
              If a site blocks live requests with a 403, 429, or bot check
              (&lt;100 chars), looks up the newest Internet Archive snapshot and
              strips toolbars before analysis.
            </p>
            <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
              If a site blocks live requests with a 403, 429, or bot check
              (&lt;100 characters), EasyFinePrint looks up the newest public
              snapshot on the Internet Archive and strips out archive toolbars
              before analyzing.
            </p>
          </div>

          {/* Tier 3 */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-start space-y-2 sm:space-y-3 min-w-0">
            <div className="flex items-start sm:items-center gap-1.5 sm:gap-3">
              <div className="w-5 h-5 sm:w-8 sm:h-8 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                <FileText className="w-3 h-3 sm:w-4 sm:h-4 text-[#5c5549] dark:text-[#1c1917]" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                  Tier 3: Manual Text Paste
                </h3>
                <span className="text-[8px] sm:text-[11px] font-mono text-[#78716c] dark:text-[#5c5549] block leading-[1.15] sm:leading-normal mt-0.5 sm:mt-0 break-words">
                  <span className="sm:hidden">User-provided text</span>
                  <span className="hidden sm:inline">
                    Direct submission with provenance tags
                  </span>
                </span>
              </div>
            </div>
            <p className="sm:hidden text-[10.5px] text-[#5c5549] dark:text-[#443e35] leading-[1.36] break-words">
              Paste text directly for walled sites. Validates legal URLs,
              enforces size bounds (URL ≤2,048, title ≤200, body ≤500k), and
              marks user provenance tags.
            </p>
            <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
              Lets you paste policy text directly for pages behind logins or
              firewalls. Validates the source URL as a legal endpoint, enforces
              size bounds (URL ≤2,048, title ≤200, body ≤500k), prevents
              duplicate system records, and marks entries as user-provided.
            </p>
          </div>

          {/* Tier 4 */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-start space-y-2 sm:space-y-3 min-w-0">
            <div className="flex items-start sm:items-center gap-1.5 sm:gap-3">
              <div className="w-5 h-5 sm:w-8 sm:h-8 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                <Database className="w-3 h-3 sm:w-4 sm:h-4 text-[#5c5549] dark:text-[#1c1917]" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                  Tier 4: Baseline Snapshot Cache
                </h3>
                <span className="text-[8px] sm:text-[11px] font-mono text-[#78716c] dark:text-[#5c5549] block leading-[1.15] sm:leading-normal mt-0.5 sm:mt-0 break-words">
                  <span className="sm:hidden">Outage fallback</span>
                  <span className="hidden sm:inline">
                    Safe fallback during site downtime
                  </span>
                </span>
              </div>
            </div>
            <p className="sm:hidden text-[10.5px] text-[#5c5549] dark:text-[#443e35] leading-[1.36] break-words">
              If both live fetches and archive lookups fail during a check, your
              last verified snapshot stays untouched so outages never overwrite
              history or cause false diffs.
            </p>
            <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
              If both live fetching and archive lookups fail during a check,
              your last verified snapshot stays untouched, so temporary outages
              never overwrite history or trigger false diffs.
            </p>
          </div>
        </div>
      </section>

      {/* Deep Architecture Grid (2x2 square grid on mobile, full 2x2 on PC) */}
      <section className="space-y-3.5 sm:space-y-4 pt-2 sm:pt-4">
        <div>
          <h2 className="text-sm sm:text-base md:text-lg font-semibold text-black dark:text-zinc-100 tracking-tight flex items-center gap-2">
            <span>Under the Hood</span>
          </h2>
          <p className="text-xs text-[#1c1917] dark:text-zinc-200">
            AI inference, security controls, discovery, and extraction internals
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
          {/* Card 1: Cloudflare Workers AI */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-start space-y-2 sm:space-y-3 min-w-0">
            <div className="flex items-start sm:items-center gap-1.5 sm:gap-3">
              <div className="w-5 h-5 sm:w-8 sm:h-8 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                <Cpu className="w-3 h-3 sm:w-4 sm:h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                  Single-Pass Gemma 4 Inference
                </h3>
                <span className="text-[8px] sm:text-[11px] font-mono text-[#78716c] dark:text-[#5c5549] block leading-[1.15] sm:leading-normal mt-0.5 sm:mt-0 break-words">
                  <span className="sm:hidden">Workers AI + fallback</span>
                  <span className="hidden sm:inline">
                    Cloudflare Workers AI with rule-based fallback
                  </span>
                </span>
              </div>
            </div>
            <p className="sm:hidden text-[10.5px] text-[#5c5549] dark:text-[#443e35] leading-[1.36] break-words">
              Evaluates policies in one pass via Google Gemma 4 (26B) for
              clauses, severity, and verbatim quotes. Deterministic hashing and
              diffing continue offline.
            </p>
            <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
              Evaluates policies in one pass using Google Gemma 4 (26B) to
              extract clause categories, severity, plain-English explanations,
              and verbatim quotes. If AI credentials aren&apos;t configured or
              hit rate limits, deterministic hashing and diffing continue
              without interruption.
            </p>
          </div>

          {/* Card 2: OWASP Top 10 & SSRF Security */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-start space-y-2 sm:space-y-3 min-w-0">
            <div className="flex items-start sm:items-center gap-1.5 sm:gap-3">
              <div className="w-5 h-5 sm:w-8 sm:h-8 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                <ShieldCheck className="w-3 h-3 sm:w-4 sm:h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                  OWASP Top 10 &amp; API Hardening
                </h3>
                <span className="text-[8px] sm:text-[11px] font-mono text-[#78716c] dark:text-[#5c5549] block leading-[1.15] sm:leading-normal mt-0.5 sm:mt-0 break-words">
                  <span className="sm:hidden">SSRF, XSS, CSP &amp; limits</span>
                  <span className="hidden sm:inline">
                    SSRF, XSS, CSP &amp; rate-limit protections
                  </span>
                </span>
              </div>
            </div>
            <p className="sm:hidden text-[10.5px] text-[#5c5549] dark:text-[#443e35] leading-[1.36] break-words">
              Follows OWASP Top 10 (2025) &amp; API Security (2023): hop-by-hop
              SSRF checks, legal-endpoint URL gating, strict CSP, rate limits,
              and anonymized audit logs.
            </p>
            <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
              Follows OWASP Top 10 (2025) and API Security Top 10 (2023)
              guidelines: hop-by-hop SSRF checks blocking private, metadata, and
              IPv6-tunneled addresses, legal-endpoint URL gating, strict CSP,
              URL sanitization, rate limits, body caps, and anonymized audit logs.
            </p>
          </div>

          {/* Card 3: Zero-Dependency Company Discovery */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-start space-y-2 sm:space-y-3 min-w-0">
            <div className="flex items-start sm:items-center gap-1.5 sm:gap-3">
              <div className="w-5 h-5 sm:w-8 sm:h-8 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                <Search className="w-3 h-3 sm:w-4 sm:h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                  Company Policy Discovery
                </h3>
                <span className="text-[8px] sm:text-[11px] font-mono text-[#78716c] dark:text-[#5c5549] block leading-[1.15] sm:leading-normal mt-0.5 sm:mt-0 break-words">
                  <span className="sm:hidden">438+ sites + live crawl</span>
                  <span className="hidden sm:inline">
                    438+ curated services with live site fallback
                  </span>
                </span>
              </div>
            </div>
            <p className="sm:hidden text-[10.5px] text-[#5c5549] dark:text-[#443e35] leading-[1.36] break-words">
              Searches 438+ curated platforms without external API keys. For
              unlisted sites, runs parallel Sitemap, Wayback CDX, DOM, JS
              LinkFinder, and optional Katana discovery.
            </p>
            <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
              Searches a built-in directory of 438+ platforms (AI tools, cloud,
              dev tools, streaming, fintech, VPNs) without external API keys.
              For unlisted companies, runs parallel Sitemap, Wayback CDX, DOM,
              JS LinkFinder, and optional Katana legal-endpoint discovery.
            </p>
          </div>

          {/* Card 4: SPA Hydration & State Scraping */}
          <div className="aspect-square sm:aspect-auto rounded-xl p-2.5 sm:p-5 bg-[#faf5ec] hover:bg-[#fffdf7] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] card-3d-interactive flex flex-col justify-start space-y-2 sm:space-y-3 min-w-0">
            <div className="flex items-start sm:items-center gap-1.5 sm:gap-3">
              <div className="w-5 h-5 sm:w-8 sm:h-8 rounded-md sm:rounded-lg bg-[#e8dfd0] dark:bg-[#dad0be] border border-[#1c1917] dark:border-black flex items-center justify-center text-[#1c1917] dark:text-[#1c1917] shrink-0 badge-3d">
                <Zap className="w-3 h-3 sm:w-4 sm:h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[10.5px] sm:text-sm font-semibold text-[#1c1917] dark:text-[#1c1917] leading-[1.15] sm:leading-snug break-words">
                  Client Hydration &amp; Sandboxed VM
                </h3>
                <span className="text-[8px] sm:text-[11px] font-mono text-[#78716c] dark:text-[#5c5549] block leading-[1.15] sm:leading-normal mt-0.5 sm:mt-0 break-words">
                  <span className="sm:hidden">Isolated Node.js VM</span>
                  <span className="hidden sm:inline">
                    Next.js, Redux &amp; isolated Node.js evaluation
                  </span>
                </span>
              </div>
            </div>
            <p className="sm:hidden text-[10.5px] text-[#5c5549] dark:text-[#443e35] leading-[1.36] break-words">
              Reads standard web pages and SPAs (React, Next.js, Redux, Vue) via
              hydration payloads or an isolated Node.js VM with secrets
              stripped.
            </p>
            <p className="hidden sm:block text-xs text-[#5c5549] dark:text-[#443e35] leading-relaxed">
              Reads both traditional web pages and JavaScript-heavy SPAs (React,
              Next.js, Redux, Vue) by inspecting client hydration payloads or
              running page scripts inside a locked-down Node.js VM with code
              generation disabled and environment secrets stripped.
            </p>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="rounded-xl p-5 sm:p-8 bg-[#1c1917] dark:bg-[#e8dfd0] card-3d text-center space-y-3.5 sm:space-y-4">
        <h2 className="text-base sm:text-xl font-semibold text-[#faf5ec] dark:text-[#1c1917]">
          Want to check a policy?
        </h2>
        <p className="text-xs sm:text-sm text-[#dfd4c0] dark:text-[#443e35] max-w-xl mx-auto leading-relaxed">
          Paste any public Terms of Use or Privacy Policy URL on the dashboard,
          or pick from over 438+ verified platforms in the directory.
        </p>
        <div className="pt-2 flex justify-center">
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#faf5ec] hover:bg-[#e8dfd0] active:bg-[#dad0be] text-[#1c1917] dark:bg-zinc-950 dark:hover:bg-black dark:active:bg-black dark:text-[#faf5ec] font-medium text-xs font-mono min-h-[44px] border border-[#faf5ec] dark:border-black btn-3d-primary"
          >
            <span>Go to Dashboard</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {/* Footnote Disclaimer */}
      <p
        id="technical-guarantees-note"
        className="text-[10px] sm:text-[11px] font-mono text-[#1c1917] dark:text-zinc-300 text-center max-w-2xl mx-auto leading-relaxed pt-1"
      >
        <span className="text-rose-600 dark:text-rose-400 font-semibold mr-1">
          *
        </span>
        &ldquo;Technical guarantees&rdquo; describe how the software checks
        quotes, hashes, and diffs, not legal advice, uptime commitments, or an
        error-free warranty. All findings and scores are informational only.
      </p>
    </div>
  );
}
