import React, { useState, useEffect, useMemo } from "react";
import {
  ArrowRight,
  Loader2,
  Globe,
  Search,
  Shield,
  AlertCircle,
  X,
  FileText,
} from "lucide-react";
import {
  getSafeHref,
  isRecognizedLegalUrl,
  LEGAL_URL_REJECTION_MESSAGE,
} from "../lib/safeUrl";

const SAMPLE_POLICIES = [
  {
    name: "GitHub Terms",
    url: "https://docs.github.com/en/site-policy/github-terms/github-terms-of-service",
  },
  { name: "Discord Terms", url: "https://discord.com/terms" },
  {
    name: "Spotify Terms",
    url: "https://www.spotify.com/legal/end-user-agreement/",
  },
  {
    name: "Google Privacy",
    url: "https://policies.google.com/privacy",
  },
];

function deriveTitleFromUrl(urlStr) {
  if (!urlStr) return "";
  try {
    const clean = urlStr.trim();
    if (clean.startsWith("/")) {
      const seg = clean.replace(/^\/+|\/+$/g, "").split("/")[0] || "Terms";
      return seg.charAt(0).toUpperCase() + seg.slice(1);
    }
    const parsed = new URL(
      clean.startsWith("http://") || clean.startsWith("https://")
        ? clean
        : `https://${clean}`,
    );
    const host = parsed.hostname.replace(/^www\./, "");
    const parts = host.split(".");
    let brand = parts.length > 2 ? parts[parts.length - 2] : parts[0] || "";
    if (brand) {
      brand = brand.charAt(0).toUpperCase() + brand.slice(1);
    }
    const path = parsed.pathname.toLowerCase();
    let docType = "Terms of Service";
    if (path.includes("privacy")) {
      docType = "Privacy Policy";
    } else if (path.includes("cookie")) {
      docType = "Cookie Policy";
    } else if (path.includes("security")) {
      docType = "Security Policy";
    } else if (
      path.includes("user-agreement") ||
      path.includes("user_agreement")
    ) {
      docType = "User Agreement";
    } else if (path.includes("acceptable") || path.includes("aup")) {
      docType = "Acceptable Use Policy";
    } else if (
      path.includes("terms") ||
      path.includes("tos") ||
      path.includes("legal")
    ) {
      docType = "Terms of Service";
    } else {
      docType = "Policy Agreement";
    }
    const derived = brand ? `${brand} ${docType}` : docType;
    return derived.slice(0, 200);
  } catch {
    return "";
  }
}

function canonicalizeUrl(urlStr) {
  if (!urlStr) return "";
  let clean = urlStr.trim();
  if (clean.startsWith("/")) {
    const cleanPath = clean
      .replace(/\/+/g, "/")
      .replace(/\/+$/, "")
      .toLowerCase();
    return cleanPath || "/";
  }
  if (!clean.startsWith("http://") && !clean.startsWith("https://")) {
    clean = "https://" + clean;
  }
  try {
    const parsed = new URL(clean);
    let host = parsed.hostname.toLowerCase();
    if (host.startsWith("www.")) {
      host = host.slice(4);
    }
    let path = parsed.pathname
      .replace(/\/+/g, "/")
      .replace(/\/+$/, "")
      .toLowerCase();
    if (!path) {
      path = "/";
    }
    return `https://${host}${path}`;
  } catch {
    return clean.toLowerCase().replace(/\/+$/, "");
  }
}

export default function UrlForm({
  onAnalyze,
  loading,
  onOpenDiscovery,
  trackedPolicies = [],
  serverError = null,
  onClearServerError,
}) {
  const [mode, setMode] = useState("url"); // 'url' | 'paste'
  const [url, setUrl] = useState("");
  const [pastedUrl, setPastedUrl] = useState("");
  const [pastedTitle, setPastedTitle] = useState("");
  const [userModifiedTitle, setUserModifiedTitle] = useState(false);
  const [rawText, setRawText] = useState("");
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);

  const serverErrorMsg =
    typeof serverError === "string" ? serverError : serverError?.message || "";
  const serverSuggestions =
    typeof serverError === "object" && Array.isArray(serverError?.suggestions)
      ? serverError.suggestions
      : [];
  const activeError = error || serverErrorMsg;

  const clearErrors = () => {
    if (error) setError("");
    if (serverErrorMsg && onClearServerError) onClearServerError();
  };

  const handleSelectSuggestedUrl = (suggestedUrl) => {
    clearErrors();
    setElapsed(0);
    if (mode === "paste") {
      setPastedUrl(suggestedUrl);
      if (rawText.trim().length >= 100) {
        onAnalyze({
          url: suggestedUrl,
          raw_text: rawText.trim(),
          title:
            pastedTitle.trim() ||
            deriveTitleFromUrl(suggestedUrl) ||
            "Policy Agreement",
        });
      }
    } else {
      setUrl(suggestedUrl);
      onAnalyze(suggestedUrl);
    }
  };

  const renderInlineError = () => {
    if (!activeError) return null;
    const suggestions = Array.from(
      new Set(
        (error ? [] : serverSuggestions)
          .map((u) => getSafeHref(u))
          .filter(Boolean),
      ),
    ).slice(0, 4);
    return (
      <div className="p-3 rounded-lg bg-rose-500/10 dark:bg-rose-100 border border-rose-300 dark:border-black text-rose-800 dark:text-rose-900 text-xs font-mono flex items-start justify-between gap-3 break-words dark:shadow-[2.5px_2.5px_0_0_#000000]">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-700 shrink-0 mt-0.5" />
          <div className="space-y-2 min-w-0">
            <span>{activeError}</span>
            {suggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-semibold text-rose-900 dark:text-rose-950">
                  Did you mean?
                </span>
                {suggestions.map((suggestedUrl) => (
                  <button
                    key={suggestedUrl}
                    type="button"
                    disabled={loading}
                    onClick={() => handleSelectSuggestedUrl(suggestedUrl)}
                    className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 dark:bg-rose-200 dark:hover:bg-rose-300 border border-rose-400/60 dark:border-black text-rose-900 dark:text-rose-950 text-[11px] underline underline-offset-2 cursor-pointer disabled:opacity-50"
                  >
                    {suggestedUrl}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={clearErrors}
          className="text-rose-600 dark:text-rose-700 hover:text-rose-800 dark:hover:text-rose-900 cursor-pointer p-1 -mr-1 rounded-md hover:bg-rose-500/20 dark:hover:bg-rose-500/20 shrink-0 min-w-[28px] min-h-[28px] flex items-center justify-center active:scale-95 transition-colors"
          title="Dismiss error"
          aria-label="Dismiss error"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  const systemUrls = useMemo(() => {
    const set = new Set();
    SAMPLE_POLICIES.forEach((s) => {
      const c = canonicalizeUrl(s.url);
      if (c) set.add(c);
    });
    set.add(canonicalizeUrl("/terms"));
    set.add(canonicalizeUrl("/privacy"));
    (trackedPolicies || []).forEach((pol) => {
      const isUser =
        pol.provenance === "user_pasted" ||
        pol.latest_analysis?.provenance === "user_pasted" ||
        pol.canonical_url?.startsWith("user://");
      if (!isUser) {
        if (pol.canonical_url) set.add(canonicalizeUrl(pol.canonical_url));
        if (pol.raw_url) set.add(canonicalizeUrl(pol.raw_url));
      }
    });
    return set;
  }, [trackedPolicies]);

  const isSystemUrl = (urlStr) => {
    if (!urlStr) return false;
    const canon = canonicalizeUrl(urlStr);
    return Boolean(canon && systemUrls.has(canon));
  };

  useEffect(() => {
    if (!loading) {
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - start) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [loading]);

  const handleSubmitUrl = (e) => {
    e.preventDefault();
    clearErrors();

    const clean = url.trim();
    if (!clean) {
      setError("Enter a policy URL");
      return;
    }

    if (clean.length > 2048) {
      setError(
        "Policy URL exceeds maximum supported length (2,048 characters)",
      );
      return;
    }

    const safeTarget = getSafeHref(clean);
    if (!safeTarget) {
      setError(
        "Enter a valid public URL (starting with https://, http://, or / without embedded credentials)",
      );
      return;
    }

    if (!isRecognizedLegalUrl(safeTarget)) {
      setError(LEGAL_URL_REJECTION_MESSAGE);
      return;
    }

    setElapsed(0);
    onAnalyze(safeTarget);
  };

  const handlePastedUrlChange = (e) => {
    const newUrl = e.target.value;
    setPastedUrl(newUrl);

    if (isSystemUrl(newUrl)) {
      if (serverError && onClearServerError) onClearServerError();
      setError(
        "This URL already exists as a system-maintained policy. User text paste is reserved for policies that cannot be retrieved automatically. Use the System Maintained tab or URL Link analysis instead.",
      );
      return;
    }
    clearErrors();

    if (!userModifiedTitle || !pastedTitle.trim()) {
      const derived = deriveTitleFromUrl(newUrl);
      if (derived) {
        setPastedTitle(derived);
      }
    }
  };

  const handlePastedTitleChange = (e) => {
    setPastedTitle(e.target.value);
    setUserModifiedTitle(e.target.value.trim().length > 0);
  };

  const handleSubmitPaste = (e) => {
    e.preventDefault();
    clearErrors();

    const cleanUrl = pastedUrl.trim();
    if (!cleanUrl) {
      setError("Policy URL is mandatory (e.g. https://company.com/terms)");
      return;
    }

    if (cleanUrl.length > 2048) {
      setError(
        "Policy URL exceeds maximum supported length (2,048 characters)",
      );
      return;
    }

    const safePastedTarget = getSafeHref(cleanUrl);
    if (!safePastedTarget) {
      setError(
        "Enter a valid URL (starting with https://, http://, or / without embedded credentials)",
      );
      return;
    }

    if (!isRecognizedLegalUrl(safePastedTarget)) {
      setError(LEGAL_URL_REJECTION_MESSAGE);
      return;
    }

    if (isSystemUrl(cleanUrl)) {
      setError(
        "This URL already exists as a system-maintained policy. User text paste is reserved for policies that cannot be retrieved automatically. Use the System Maintained tab or URL Link analysis instead.",
      );
      return;
    }

    if (pastedTitle.trim().length > 200) {
      setError(
        "Agreement title exceeds maximum allowed length (200 characters)",
      );
      return;
    }

    const cleanText = rawText.trim();
    if (!cleanText) {
      setError("Please paste the policy agreement text");
      return;
    }

    if (cleanText.length < 100) {
      setError(
        `Pasted text is too short (${cleanText.length} chars). Minimum 100 characters required for clause risk auditing.`,
      );
      return;
    }

    const finalTitle =
      pastedTitle.trim() || deriveTitleFromUrl(cleanUrl) || "Policy Agreement";
    setElapsed(0);
    onAnalyze({
      url: cleanUrl,
      raw_text: cleanText,
      title: finalTitle,
    });
  };

  const handleSelectSample = (sampleUrl) => {
    setUrl(sampleUrl);
    clearErrors();
  };

  const getActiveSelfUrl = (path) => {
    if (typeof window !== "undefined" && window.location?.origin) {
      return `${window.location.origin}${path}`;
    }
    return `https://easyfineprint.vercel.app${path}`;
  };

  const handleTestSelfPolicy = (path) => {
    const fullUrl = getActiveSelfUrl(path);
    setUrl(fullUrl);
    clearErrors();
    onAnalyze(fullUrl);
  };

  return (
    <div className="w-full">
      <div className="panel card-3d rounded-xl p-4 sm:p-6 dark:[--bg-surface:#e8dfd0] dark:[--text-high:#1c1917] dark:[--edge-card:#000000] dark:[--shadow-card:#000000] dark:[--edge-btn:#000000] dark:[--shadow-btn:#52525b] dark:[--shadow-btn-hover:#27272a] dark:[--shadow-btn-primary:#52525b] dark:[--shadow-well:#000000] dark:border-black dark:shadow-[4px_4px_0_0_#000000,5px_5px_0_0_#52525b]">
        {/* Input Mode Selector (URL Link vs Direct Paste) */}
        <div className="flex items-center gap-1.5 p-1 bg-[#1c1917] dark:bg-[#dad0be] rounded-lg segmented-3d dark:border-black dark:shadow-[2.5px_2.5px_0_0_#000000] w-fit mb-4">
          <button
            type="button"
            onClick={() => {
              setMode("url");
              clearErrors();
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-mono transition-all cursor-pointer flex items-center gap-1.5 ${
              mode === "url"
                ? "bg-[#faf5ec] dark:bg-zinc-950 text-[#1c1917] dark:text-[#faf5ec] font-medium btn-3d-sm dark:border-black dark:shadow-[2px_2px_0_0_#52525b]"
                : "text-[#e5ddcf] dark:text-[#292524] hover:text-[#faf5ec] dark:hover:text-black hover:bg-[#292524] dark:hover:bg-[#e8dfd0]/70"
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>URL Link</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("paste");
              clearErrors();
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-mono transition-all cursor-pointer flex items-center gap-1.5 ${
              mode === "paste"
                ? "bg-[#faf5ec] dark:bg-zinc-950 text-[#1c1917] dark:text-[#faf5ec] font-medium btn-3d-sm dark:border-black dark:shadow-[2px_2px_0_0_#52525b]"
                : "text-[#e5ddcf] dark:text-[#292524] hover:text-[#faf5ec] dark:hover:text-black hover:bg-[#292524] dark:hover:bg-[#e8dfd0]/70"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Paste Text</span>
          </button>
        </div>

        {mode === "url" ? (
          /* URL Form */
          <form
            onSubmit={handleSubmitUrl}
            className="space-y-3.5 sm:space-y-3"
            noValidate
          >
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-2.5">
              <div className="relative flex-1">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#78716c] dark:text-zinc-500">
                  <Globe className="w-4 h-4 shrink-0" />
                </div>
                <input
                  type="text"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    clearErrors();
                  }}
                  disabled={loading}
                  maxLength={2048}
                  placeholder="Paste Terms or Privacy Policy URL (or /terms, /privacy)..."
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  className="w-full pl-10 pr-10 py-3 sm:py-2.5 rounded-lg bg-[#fffdf8] dark:bg-[#f5eedf] border border-[#1c1917] hover:border-black dark:border-black dark:hover:border-black text-[#1c1917] dark:text-[#1c1917] placeholder-[#78716c] dark:placeholder-[#78716c] text-base sm:text-sm focus:outline-none focus:border-black dark:focus:border-black focus:ring-1 focus:ring-black/40 dark:focus:ring-black/25 disabled:opacity-50 font-mono min-h-[44px] input-3d"
                />
                {url && !loading && (
                  <button
                    type="button"
                    onClick={() => {
                      setUrl("");
                      clearErrors();
                    }}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#78716c] hover:text-[#1c1917] dark:text-zinc-500 dark:hover:text-zinc-950 transition-colors cursor-pointer"
                    title="Clear URL input"
                    aria-label="Clear URL input"
                  >
                    <X className="w-4 h-4 shrink-0" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full sm:w-auto px-5 py-3 sm:py-2.5 rounded-lg bg-[#1c1917] hover:bg-[#292524] active:bg-black text-[#faf5ec] dark:bg-zinc-950 dark:hover:bg-zinc-900 dark:active:bg-black dark:text-[#faf5ec] font-medium text-sm sm:text-xs font-mono flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shrink-0 min-h-[44px] border border-[#1c1917] dark:border-zinc-950 btn-3d-primary"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 animate-spin" />
                    <span>Processing...</span>
                  </>
                ) : (
                  <>
                    <span>Analyze Policy</span>
                    <ArrowRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </>
                )}
              </button>
            </div>

            {loading && (
              <div className="p-3.5 rounded-lg bg-[#f5eedf] dark:bg-[#f5eedf] border border-[#1c1917] dark:border-black space-y-2.5 font-mono text-xs shadow-[2.5px_2.5px_0_0_#1c1917] dark:shadow-[2.5px_2.5px_0_0_#000000]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[#1c1917] dark:text-[#1c1917]">
                  <span className="flex items-start sm:items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#78716c] dark:text-[#5c5549] shrink-0 mt-0.5 sm:mt-0" />
                    <span className="leading-tight">
                      {elapsed < 4
                        ? "Fetching document & validating security rules..."
                        : elapsed < 8
                          ? "Extracting text & calculating baseline hash..."
                          : elapsed < 30
                            ? "Evaluating policy clauses with Gemma 4..."
                            : "Verifying verbatim citations against source text..."}
                    </span>
                  </span>
                  <span className="text-[#5c5549] dark:text-[#1c1917] font-semibold self-end sm:self-auto shrink-0 bg-[#e5ddcf] dark:bg-[#e5ddcf] px-2 py-0.5 rounded border border-[#d5cbba] dark:border-black">
                    {elapsed}s
                  </span>
                </div>
                <div className="flex flex-col xs:flex-row xs:items-center justify-between gap-1 text-[11px] text-[#78716c] dark:text-[#5c5549]">
                  <span>Single-pass clause evaluation (Gemma 4)</span>
                  <span>
                    {elapsed < 30
                      ? "Realistic estimate: ~20-30s"
                      : "Deep verification in progress..."}
                  </span>
                </div>
                <div className="w-full bg-[#e5ddcf] dark:bg-[#e5ddcf] h-1.5 rounded-full overflow-hidden border border-[#d5cbba] dark:border-black">
                  <div
                    className="bg-[#1c1917] dark:bg-zinc-950 h-full transition-all duration-300"
                    style={{
                      width: `${Math.min(96, Math.max(8, (elapsed / 35) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {renderInlineError()}

            {/* OR Lookup by company name */}
            <div className="pt-0.5 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
              <div className="flex items-center gap-3 sm:shrink-0">
                <span className="h-px flex-1 bg-[#d5cbba] dark:bg-[#c2b7a3] sm:hidden" />
                <span className="text-[11px] font-mono font-medium uppercase tracking-wider text-[#78716c] dark:text-[#5c5549] shrink-0">
                  OR
                </span>
                <span className="h-px flex-1 bg-[#d5cbba] dark:bg-[#c2b7a3] sm:hidden" />
              </div>

              <button
                type="button"
                onClick={onOpenDiscovery}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-1.5 rounded-lg bg-[#fffdf8] hover:bg-[#f5eedf] active:bg-[#e8dfd0] dark:bg-[#f5eedf] dark:hover:bg-[#faf5ec] dark:active:bg-[#e8dfd0] text-[#1c1917] dark:text-[#1c1917] text-xs font-mono font-medium cursor-pointer min-h-[42px] sm:min-h-[36px] btn-3d-secondary shrink-0"
              >
                <Search className="w-3.5 h-3.5 text-[#5c5549] dark:text-[#443e35] shrink-0" />
                <span>Lookup by company name</span>
              </button>

              <span className="hidden sm:block h-px flex-1 bg-[#d5cbba] dark:bg-[#c2b7a3]" />
            </div>

            {/* Quick samples */}
            <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-2 text-xs text-[#5c5549] dark:text-zinc-600">
              <span className="text-[#78716c] dark:text-zinc-600 text-[11px] font-mono shrink-0">
                Samples:
              </span>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-1.5 w-full sm:w-auto">
                {SAMPLE_POLICIES.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => handleSelectSample(item.url)}
                    disabled={loading}
                    className="w-full sm:w-auto justify-center px-2.5 py-1.5 sm:py-0.5 rounded-md bg-[#e8dfd0] dark:bg-zinc-950 hover:bg-[#ded4c0] dark:hover:bg-zinc-800 active:bg-[#d5cbba] dark:active:bg-black text-[#1c1917] dark:text-[#faf5ec] hover:text-black dark:hover:text-white cursor-pointer text-xs sm:text-[11px] min-h-[34px] sm:min-h-0 flex items-center text-center font-mono btn-3d-sm"
                  >
                    <span>{item.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Self-Policy Verification */}
            <div className="pt-2 flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#78716c] dark:text-zinc-600">
              <span>Or audit our own policies:</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleTestSelfPolicy("/terms")}
                  disabled={loading}
                  className="text-[#5c5549] dark:text-zinc-800 hover:text-[#1c1917] dark:hover:text-black underline underline-offset-3 decoration-[#bfb4a0] dark:decoration-zinc-400 hover:decoration-[#1c1917] dark:hover:decoration-black transition-colors cursor-pointer disabled:opacity-50"
                >
                  Terms of Use
                </button>
                <span className="text-[#bfb4a0] dark:text-zinc-400">
                  &middot;
                </span>
                <button
                  type="button"
                  onClick={() => handleTestSelfPolicy("/privacy")}
                  disabled={loading}
                  className="text-[#5c5549] dark:text-zinc-800 hover:text-[#1c1917] dark:hover:text-black underline underline-offset-3 decoration-[#bfb4a0] dark:decoration-zinc-400 hover:decoration-[#1c1917] dark:hover:decoration-black transition-colors cursor-pointer disabled:opacity-50"
                >
                  Privacy Policy
                </button>
              </div>
            </div>
          </form>
        ) : (
          /* Direct Text Paste Form */
          <form
            onSubmit={handleSubmitPaste}
            className="space-y-3.5 sm:space-y-3"
            noValidate
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
              <div>
                <label className="block text-[11px] font-mono text-[#5c5549] dark:text-zinc-700 mb-1">
                  <span>Policy URL</span>{" "}
                  <span className="text-rose-500 dark:text-rose-600">*</span>{" "}
                  <span className="text-[#78716c] dark:text-zinc-500">
                    (max 2,048 chars)
                  </span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={pastedUrl}
                    onChange={handlePastedUrlChange}
                    disabled={loading}
                    maxLength={2048}
                    placeholder="https://company.com/terms (mandatory for tracking)"
                    className="w-full pl-3 pr-8 py-2 rounded-lg bg-[#fffdf8] dark:bg-[#f5eedf] border border-[#1c1917] dark:border-black text-[#1c1917] dark:text-[#1c1917] placeholder-[#8c8273] dark:placeholder-[#78716c] text-xs focus:outline-none focus:border-black dark:focus:border-black font-mono input-3d"
                  />
                  {pastedUrl && !loading && (
                    <button
                      type="button"
                      onClick={() => {
                        setPastedUrl("");
                        if (!userModifiedTitle) {
                          setPastedTitle("");
                        }
                        clearErrors();
                      }}
                      className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-[#78716c] hover:text-[#1c1917] dark:text-zinc-500 dark:hover:text-zinc-950 transition-colors cursor-pointer"
                      title="Clear Policy URL"
                      aria-label="Clear Policy URL"
                    >
                      <X className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-[#5c5549] dark:text-zinc-700 mb-1 flex items-center justify-between">
                  <span>
                    Agreement Title{" "}
                    <span className="text-[#78716c] dark:text-zinc-500">
                      (Optional)
                    </span>
                  </span>
                  <span className="text-[#78716c] dark:text-zinc-500 text-[10px]">
                    {pastedTitle.length}/200
                  </span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={pastedTitle}
                    onChange={handlePastedTitleChange}
                    disabled={loading}
                    maxLength={200}
                    placeholder="e.g. Acme Terms of Service"
                    className="w-full pl-3 pr-8 py-2 rounded-lg bg-[#fffdf8] dark:bg-[#f5eedf] border border-[#1c1917] dark:border-black text-[#1c1917] dark:text-[#1c1917] placeholder-[#8c8273] dark:placeholder-[#78716c] text-xs focus:outline-none focus:border-black dark:focus:border-black font-mono input-3d"
                  />
                  {pastedTitle && !loading && (
                    <button
                      type="button"
                      onClick={() => {
                        setPastedTitle("");
                        setUserModifiedTitle(false);
                        clearErrors();
                      }}
                      className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-[#78716c] hover:text-[#1c1917] dark:text-zinc-500 dark:hover:text-zinc-950 transition-colors cursor-pointer"
                      title="Clear Agreement Title"
                      aria-label="Clear Agreement Title"
                    >
                      <X className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#5c5549] dark:text-zinc-700 mb-1.5">
                <span>Agreement Full Text Body</span>
                <span
                  className={`shrink-0 font-mono ${
                    rawText.trim().length >= 100
                      ? "text-emerald-700 dark:text-emerald-700"
                      : "text-[#78716c] dark:text-zinc-500"
                  }`}
                >
                  {rawText.trim().length} chars (min. 100)
                </span>
              </div>
              <div className="relative">
                <textarea
                  value={rawText}
                  onChange={(e) => {
                    setRawText(e.target.value);
                    clearErrors();
                  }}
                  disabled={loading}
                  rows={7}
                  maxLength={500000}
                  placeholder="Paste the raw terms of service or privacy agreement text directly here..."
                  className="w-full p-3 pr-16 rounded-lg bg-[#fffdf8] dark:bg-[#f5eedf] border border-[#1c1917] dark:border-black text-[#1c1917] dark:text-[#1c1917] placeholder-[#8c8273] dark:placeholder-[#78716c] text-xs focus:outline-none focus:border-black dark:focus:border-black font-mono resize-y min-h-[140px] input-3d"
                />
                {rawText && !loading && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawText("");
                      clearErrors();
                    }}
                    className="absolute top-2.5 right-2.5 z-10 px-2 py-0.5 rounded bg-[#e8dfd0] hover:bg-[#ded4c0] text-[#1c1917] hover:text-black text-[10px] font-mono dark:bg-zinc-950 dark:hover:bg-zinc-800 dark:text-zinc-100 dark:hover:text-white cursor-pointer btn-3d-sm"
                    title="Clear agreement text body"
                    aria-label="Clear agreement text body"
                  >
                    clear
                  </button>
                )}
              </div>
            </div>

            {/* Provenance Notice */}
            <div className="p-2.5 rounded-lg bg-[#f5eedf] dark:bg-[#dad0be]/85 border border-[#1c1917] dark:border-black text-[11px] font-mono text-[#443e35] dark:text-[#292524] flex items-start gap-2 shadow-[2px_2px_0_0_#1c1917] dark:shadow-[2px_2px_0_0_#000000]">
              <Shield className="w-3.5 h-3.5 text-[#5c5549] dark:text-zinc-700 shrink-0 mt-0.5" />
              <span>
                Provenance Notice: User-pasted agreements are audited
                statelessly and tagged with a &quot;User-Provided Content&quot;
                notice in compliance and diff records.
              </span>
            </div>

            {renderInlineError()}

            <button
              type="submit"
              disabled={
                loading ||
                !pastedUrl.trim() ||
                rawText.trim().length < 100 ||
                isSystemUrl(pastedUrl)
              }
              className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-[#1c1917] hover:bg-[#292524] active:bg-black text-[#faf5ec] dark:bg-zinc-950 dark:hover:bg-zinc-900 dark:active:bg-black dark:text-[#faf5ec] font-medium text-xs font-mono flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer min-h-[42px] border border-[#1c1917] dark:border-zinc-950 btn-3d-primary"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Auditing Pasted Text...</span>
                </>
              ) : (
                <>
                  <span>Audit Pasted Agreement</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* Scope / Privacy note */}
        <p className="mt-3 flex items-start sm:items-center gap-1.5 text-[10px] text-[#78716c]/85 dark:text-[#5c5549]/80 font-mono leading-snug">
          <Shield className="w-3 h-3 shrink-0 opacity-75 mt-0.5 sm:mt-0" />
          <span>
            Supports public Terms &amp; Privacy Policies. Analyzed statelessly
            without storing personal data.
          </span>
        </p>
      </div>
    </div>
  );
}
