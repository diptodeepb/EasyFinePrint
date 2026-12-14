import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Scale,
  Copy,
  Check,
  ChevronRight,
  ExternalLink,
  Loader2,
} from "lucide-react";
import { api } from "../lib/api";
import termsRaw from "../../../docs/TERMS_OF_USE.md?raw";
import MarkdownDocViewer from "../components/MarkdownDocViewer";

export default function TermsOfService() {
  const navigate = useNavigate();
  const [analyzing, setAnalyzing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const handleRunAnalysis = async () => {
    try {
      setAnalyzing(true);
      setError("");
      const policy = await api.analyzeSelfPolicy("terms");
      navigate(`/policies/${policy.id}`);
    } catch (err) {
      setError(err.message || "Failed to analyze terms.");
      setAnalyzing(false);
    }
  };

  const copyTerms = () => {
    navigator.clipboard.writeText(termsRaw);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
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
        <span className="text-black dark:text-zinc-100">Terms of Use</span>
      </nav>

      {/* Document Header */}
      <header className="space-y-4 border-b border-[#d5cbba] dark:border-zinc-700 pb-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1c1917] dark:text-zinc-100">
            Terms of Use
          </h1>
          <p className="text-xs sm:text-sm text-[#1c1917] dark:text-zinc-200 flex items-center gap-1.5 flex-wrap">
            <span>Effective Date: November 27, 2026</span>
            <span className="text-[#292524] dark:text-zinc-400">&middot;</span>
            <a
              href="https://github.com/diptodeepb/EasyFinePrint/blob/main/LICENSE"
              target="_blank"
              rel="noopener noreferrer"
              className="text-black dark:text-zinc-100 hover:text-black dark:hover:text-white underline underline-offset-2 transition-colors inline-flex items-center gap-1 group"
            >
              <span>Apache License 2.0</span>
              <ExternalLink className="w-3 h-3 text-[#292524] dark:text-zinc-300 group-hover:text-black dark:group-hover:text-white transition-colors" />
            </a>
          </p>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleRunAnalysis}
              disabled={analyzing}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-[#1c1917] hover:bg-[#292524] active:bg-[#0c0a09] text-[#faf5ec] dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] dark:active:bg-[#dad0be] dark:text-[#1c1917] dark:border-black font-medium border border-[#1c1917] text-xs font-mono cursor-pointer disabled:opacity-50 btn-3d-primary"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-current" />
                  <span>Analyzing document...</span>
                </>
              ) : (
                <>
                  <Scale className="w-3.5 h-3.5 text-current" />
                  <span>Analyze with EasyFinePrint</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={copyTerms}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#faf5ec] hover:bg-[#e2d9c7] active:bg-[#ded6c6] text-[#1c1917] dark:bg-zinc-950 dark:hover:bg-black dark:active:bg-black dark:text-[#faf5ec] dark:hover:text-[#faf5ec] dark:border-black text-xs font-mono cursor-pointer btn-3d-secondary"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#5c5549] dark:text-[#faf5ec]" />
                  <span>Copy text</span>
                </>
              )}
            </button>
          </div>

          <a
            href="https://github.com/diptodeepb/EasyFinePrint/blob/main/docs/TERMS_OF_USE.md"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-mono text-[#1c1917] hover:text-black dark:text-zinc-200 dark:hover:text-white transition-colors group"
          >
            <span>View markdown source</span>
            <ExternalLink className="w-3 h-3 text-[#292524] dark:text-zinc-300 group-hover:text-[#1c1917] dark:group-hover:text-white transition-colors" />
          </a>
        </div>

        {error && (
          <div className="text-xs font-mono text-rose-800 dark:text-rose-300 bg-rose-500/10 dark:bg-rose-950/30 border border-rose-500/30 dark:border-rose-900/40 p-2.5 rounded-md">
            {error}
          </div>
        )}
      </header>

      {/* Formal Legal Notice Box */}
      <section
        aria-label="Legal Notice and Informational Disclaimer"
        className="rounded-xl bg-[#fffdf7] dark:bg-[#f5eedf] border border-[#1c1917] dark:border-black shadow-[4px_4px_0_0_#1c1917,5px_5px_0_0_#8c806c] dark:shadow-[4px_4px_0_0_#000000,5px_5px_0_0_#52525b] overflow-hidden font-mono"
      >
        <div className="px-4 sm:px-5 py-2.5 bg-[#1c1917] dark:bg-zinc-950 text-[#faf5ec] border-b border-[#1c1917] dark:border-black flex items-center gap-2">
          <Scale className="w-4 h-4 text-[#faf5ec] shrink-0" />
          <span className="font-semibold uppercase tracking-wider text-[11px]">
            Legal Notice &amp; Informational Disclaimer
          </span>
        </div>
        <div className="p-4 sm:p-5 border-l-4 border-l-[#1c1917] dark:border-black">
          <p className="text-xs text-[#1c1917] dark:text-[#1c1917] leading-relaxed">
            EasyFinePrint provides automated paragraph diffing, cryptographic
            hash verification, and natural language heuristics for informational
            and developer transparency purposes only. EasyFinePrint is not a
            law firm, does not provide formal legal counsel or statutory
            certifications, and does not establish an attorney-client
            relationship. Users should consult licensed legal counsel for
            binding contractual matters.
          </p>
        </div>
      </section>

      {/* Document Body rendered dynamically from docs/TERMS_OF_USE.md */}
      <MarkdownDocViewer markdown={termsRaw} id="terms-content-body" />

      {/* Footer Navigation */}
      <div className="flex items-center justify-between pt-4 border-t border-[#d5cbba] dark:border-zinc-700 text-xs font-mono text-[#1c1917] dark:text-zinc-200">
        <Link
          to="/privacy"
          className="hover:text-[#1c1917] dark:hover:text-white transition-colors"
        >
          &larr; View Privacy Policy
        </Link>
        <Link
          to="/"
          className="hover:text-[#1c1917] dark:hover:text-white transition-colors"
        >
          Return to Dashboard &rarr;
        </Link>
      </div>
    </div>
  );
}
