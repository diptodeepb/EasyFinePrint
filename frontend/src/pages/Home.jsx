import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  ExternalLink,
  ChevronRight,
  ChevronLeft,
  Search,
  RefreshCw,
  Loader2,
  AlertCircle,
  Database,
  Clock,
  X,
  ShieldCheck,
} from "lucide-react";
import { api } from "../lib/api";
import { formatLocalDate } from "../lib/dateUtils";
import { getSafeHref } from "../lib/safeUrl";
import {
  getCachedPolicies,
  isCacheStale,
  invalidatePoliciesCache,
  getCooldownRemaining,
  startRefreshCooldown,
  fetchPoliciesWithCache,
  STALE_TIME_MS,
  COOLDOWN_DURATION_MS,
} from "../lib/policiesCache";
import UrlForm from "../components/UrlForm";
import DiscoveryModal from "../components/DiscoveryModal";
import TypewriterText from "../components/TypewriterText";

const PAGE_SIZE = 8;

function getRiskTier(analysis) {
  if (!analysis) return { level: "", score: null };
  const score = analysis.risk_score;
  const rawLevel = (analysis.risk_level || "").toLowerCase();
  const level =
    rawLevel ||
    (score > 74
      ? "high"
      : score > 55
      ? "elevated"
      : score > 30
      ? "moderate"
      : score !== null && score !== undefined
      ? "low"
      : "");
  return { level, score };
}

/**
 * Multi-tier fuzzy matching algorithm:
 * 1. Exact substring match in title/URL (highest priority)
 * 2. Token match (all words present in text)
 * 3. Subsequence match (characters in sequential order)
 */
function fuzzyMatchPolicy(policy, query) {
  if (!query) return { match: true, score: 0 };
  const q = query.trim().toLowerCase();
  if (!q) return { match: true, score: 0 };

  const title = (policy.title || "").toLowerCase();
  const canonical = (policy.canonical_url || "").toLowerCase();
  const url = (policy.url || "").toLowerCase();
  const { level, score } = getRiskTier(policy.latest_analysis);
  const scoreStr = score !== undefined && score !== null ? String(score) : "";

  // 1. Exact substring in title
  const titleIdx = title.indexOf(q);
  if (titleIdx !== -1) {
    const isWordStart =
      titleIdx === 0 ||
      title[titleIdx - 1] === " " ||
      title[titleIdx - 1] === "|";
    return { match: true, score: 1000 + (isWordStart ? 250 : 0) - titleIdx };
  }

  // 2. Exact substring in canonical URL or URL
  const urlIdx = canonical.indexOf(q);
  if (urlIdx !== -1) {
    return { match: true, score: 800 - urlIdx };
  }

  // 3. Exact match in risk level or score
  if (level.includes(q) || scoreStr === q) {
    return { match: true, score: 600 };
  }

  // 4. Token match: all space-separated tokens in query appear in policy info
  const combined = `${title} ${canonical} ${url} ${level}`;
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    const allTokensMatch = tokens.every((token) => combined.includes(token));
    if (allTokensMatch) {
      return { match: true, score: 500 };
    }
  }

  // 5. Sequential subsequence match (fzf-style)
  const targetForSubseq = `${title} ${canonical}`;
  let qIdx = 0;
  let subseqScore = 0;
  let lastMatch = -1;
  for (let i = 0; i < targetForSubseq.length && qIdx < q.length; i++) {
    if (targetForSubseq[i] === q[qIdx]) {
      if (lastMatch === i - 1) {
        subseqScore += 20; // Consecutive character bonus
      } else {
        subseqScore += 5;
      }
      lastMatch = i;
      qIdx++;
    }
  }

  if (qIdx === q.length) {
    return { match: true, score: 200 + subseqScore };
  }

  return { match: false, score: 0 };
}

export default function Home() {
  const navigate = useNavigate();
  const cached = getCachedPolicies();
  const [policies, setPolicies] = useState(() => (cached ? cached.data : []));
  const [loadingPolicies, setLoadingPolicies] = useState(() => !cached);
  const [isRevalidating, setIsRevalidating] = useState(false);
  const [cooldownRemaining, setCooldownRemaining] = useState(() => getCooldownRemaining());
  const [hoveredCooldownSnapshot, setHoveredCooldownSnapshot] = useState(null);
  const isHoveringRefreshRef = useRef(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState("");
  const [isDiscoveryOpen, setIsDiscoveryOpen] = useState(false);

  // Search & Pagination State
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [policyTab, setPolicyTab] = useState("system"); // "system" | "user"

  // 30-second cooldown timer management
  useEffect(() => {
    if (cooldownRemaining <= 0) return;
    const timer = setInterval(() => {
      const remaining = getCooldownRemaining();
      setCooldownRemaining(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownRemaining]);

  // Session caching & Stale-While-Revalidate (SWR) policy loader
  useEffect(() => {
    let isMounted = true;

    async function loadPolicies(force = false) {
      const hasCached = !!getCachedPolicies();
      if (!hasCached) {
        setLoadingPolicies(true);
      } else {
        setIsRevalidating(true);
      }

      try {
        const data = await fetchPoliciesWithCache({ force, limit: 100 });
        if (isMounted) {
          setPolicies(data);
        }
      } catch (err) {
        console.error("Failed to load policies:", err);
      } finally {
        if (isMounted) {
          setLoadingPolicies(false);
          setIsRevalidating(false);
        }
      }
    }

    // On mount: fetch if no cache exists or if cache is stale
    if (!getCachedPolicies() || isCacheStale()) {
      loadPolicies(!getCachedPolicies());
    }

    // Auto-update in background every STALE_TIME_MS when tab is visible
    const syncInterval = setInterval(() => {
      if (document.visibilityState === "visible" && isCacheStale()) {
        loadPolicies(true);
      }
    }, STALE_TIME_MS);

    // Visibility restore check
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && isCacheStale()) {
        loadPolicies(true);
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      clearInterval(syncInterval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const handleManualRefresh = async () => {
    if (cooldownRemaining > 0 || isRevalidating || loadingPolicies) return;
    try {
      setIsRevalidating(true);
      const freshData = await fetchPoliciesWithCache({ force: true, limit: 100 });
      setPolicies(freshData);
      const remaining = startRefreshCooldown(COOLDOWN_DURATION_MS);
      setCooldownRemaining(remaining);
      if (isHoveringRefreshRef.current && remaining > 0) {
        setHoveredCooldownSnapshot(remaining);
      }
    } catch (err) {
      console.error("Failed to refresh policies:", err);
    } finally {
      setIsRevalidating(false);
    }
  };

  const isUserMaintained = (pol) => {
    return (
      pol?.provenance === "user_pasted" ||
      pol?.latest_analysis?.provenance === "user_pasted" ||
      pol?.extractor === "user_pasted"
    );
  };

  const systemCount = useMemo(() => {
    return policies.filter((p) => !isUserMaintained(p)).length;
  }, [policies]);

  const userCount = useMemo(() => {
    return policies.filter((p) => isUserMaintained(p)).length;
  }, [policies]);

  const tabPolicies = useMemo(() => {
    if (policyTab === "user") {
      return policies.filter((p) => isUserMaintained(p));
    }
    return policies.filter((p) => !isUserMaintained(p));
  }, [policies, policyTab]);

  // Filtered & Ranked policies via Fuzzy Search
  const filteredPolicies = useMemo(() => {
    if (!searchQuery.trim()) {
      return tabPolicies;
    }
    return tabPolicies
      .map((pol) => {
        const res = fuzzyMatchPolicy(pol, searchQuery);
        return { pol, match: res.match, score: res.score };
      })
      .filter((entry) => entry.match)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.pol);
  }, [tabPolicies, searchQuery]);

  // Pagination calculations (4 per page)
  const totalPages = Math.max(
    1,
    Math.ceil(filteredPolicies.length / PAGE_SIZE),
  );
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * PAGE_SIZE;
  const endIndex = Math.min(startIndex + PAGE_SIZE, filteredPolicies.length);
  const paginatedPolicies = filteredPolicies.slice(startIndex, endIndex);

  // Window of up to 4 page numbers
  const getVisiblePages = () => {
    const maxVisible = 4;
    if (totalPages <= maxVisible) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    let start = Math.max(1, safeCurrentPage - 1);
    let end = start + maxVisible - 1;
    if (end > totalPages) {
      end = totalPages;
      start = Math.max(1, end - maxVisible + 1);
    }
    const pages = [];
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  };

  const handleTabChange = (newTab) => {
    if (newTab !== policyTab) {
      setPolicyTab(newTab);
      setCurrentPage(1);
    }
  };

  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    setCurrentPage(1);
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setCurrentPage(1);
  };

  const handlePageChange = (newPage) => {
    setCurrentPage(newPage);
  };

  const handleAnalyze = async (url) => {
    setAnalyzing(true);
    setAnalyzeError("");
    try {
      const policy = await api.analyzePolicy(url);
      invalidatePoliciesCache();
      navigate(`/policies/${policy.id}`);
    } catch (err) {
      setAnalyzeError(err.message || "Failed to analyze policy URL");
      setAnalyzing(false);
    }
  };

  const handleSelectDiscoveryUrl = (url) => {
    handleAnalyze(url);
  };

  return (
    <div className="flex flex-col gap-8 sm:gap-12 pb-14 sm:pb-16 pt-3 sm:pt-8 max-w-5xl mx-auto px-3.5 sm:px-6">
      {/* Hero Header */}
      <section className="space-y-3.5 sm:space-y-4">
        <div className="space-y-1 sm:space-y-2">
          <h1 className="text-[1.375rem] min-[400px]:text-2xl md:text-3xl font-bold text-black dark:text-zinc-100 tracking-tight leading-snug sm:leading-tight">
            <TypewriterText />
          </h1>
          <p className="text-xs sm:text-sm text-black dark:text-zinc-200 max-w-2xl leading-relaxed">
            Audit public legal agreements for mandatory arbitration, broad data
            sharing, and unilateral terms. Grounded in verbatim citations with
            automated revision tracking.
          </p>
        </div>

        {/* Global Error Banner */}
        {analyzeError && (
          <div className="p-3.5 rounded-lg bg-rose-500/10 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-900/60 text-rose-800 dark:text-rose-300 text-xs font-mono flex items-start justify-between gap-3 break-words">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <div>
                <span className="font-semibold text-rose-900 dark:text-rose-200">
                  Unable to analyze policy:{" "}
                </span>
                <span>{analyzeError}</span>
              </div>
            </div>
            <button
              onClick={() => setAnalyzeError("")}
              className="text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-200 cursor-pointer p-1.5 -mr-1 -mt-1 rounded-md hover:bg-rose-500/20 dark:hover:bg-rose-900/40 shrink-0 min-w-[32px] min-h-[32px] flex items-center justify-center active:scale-95"
              title="Dismiss error"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* URL Form */}
        <UrlForm
          onAnalyze={handleAnalyze}
          loading={analyzing}
          onOpenDiscovery={() => setIsDiscoveryOpen(true)}
          trackedPolicies={policies}
        />
      </section>

      {/* Tracked Policies Section */}
      <section className="space-y-3.5 sm:space-y-3 dark:[--bg-surface:#e8dfd0] dark:[--text-high:#1c1917] dark:[--edge-card:#000000] dark:[--edge-card-strong:#000000] dark:[--shadow-card:#000000] dark:[--shadow-card-hover:#000000] dark:[--edge-btn:#000000] dark:[--shadow-btn:#52525b] dark:[--shadow-btn-hover:#27272a] dark:[--shadow-btn-primary:#52525b] dark:[--shadow-well:#000000]">
        {/* Dedicated Line: Section Title & Description */}
        <div>
          <h2 className="text-sm font-semibold text-[#1c1917] dark:text-zinc-100 tracking-tight flex items-center gap-1.5">
            <span>Tracked Policies</span>
            {policies.length > 0 && (
              <span className="font-mono text-xs font-normal text-[#292524] dark:text-zinc-300">
                ({policies.length})
              </span>
            )}
          </h2>
          <p className="text-xs text-[#1c1917] dark:text-zinc-200">
            Monitored documents and baseline status
          </p>
        </div>

        {/* Dedicated Line: Left-aligned Tabs and Right-aligned Search/Refresh on PC */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-1">
          {/* Switchable Ingestion Tabs (Left-aligned) */}
          <div className="h-[36px] inline-flex items-center p-1 rounded-lg bg-[#1c1917] dark:bg-[#dad0be] segmented-3d dark:border-black dark:shadow-[2.5px_2.5px_0_0_#000000] text-[11px] font-mono self-start">
            <button
              type="button"
              onClick={() => handleTabChange("system")}
              className={`h-full px-2.5 rounded-md transition-all cursor-pointer flex items-center gap-1.5 text-[11px] leading-none ${
                policyTab === "system"
                  ? "bg-[#faf5ec] dark:bg-zinc-950 text-[#1c1917] dark:text-[#faf5ec] font-medium btn-3d-sm dark:border-black dark:shadow-[2px_2px_0_0_#52525b]"
                  : "text-[#e5ddcf] dark:text-[#292524] hover:text-[#faf5ec] dark:hover:text-black"
              }`}
            >
              <span>System Maintained</span>
              <span
                className={`text-[10px] ${
                  policyTab === "system" ? "text-[#5c5549] dark:text-[#d5cbba]" : "text-[#bfb4a0] dark:text-[#5c5549]"
                }`}
              >
                ({systemCount})
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("user")}
              className={`h-full px-2.5 rounded-md transition-all cursor-pointer flex items-center gap-1.5 text-[11px] leading-none ${
                policyTab === "user"
                  ? "bg-[#faf5ec] dark:bg-zinc-950 text-[#1c1917] dark:text-[#faf5ec] font-medium btn-3d-sm dark:border-black dark:shadow-[2px_2px_0_0_#52525b]"
                  : "text-[#e5ddcf] dark:text-[#292524] hover:text-[#faf5ec] dark:hover:text-black"
              }`}
            >
              <span>User Maintained</span>
              <span
                className={`text-[10px] ${
                  policyTab === "user" ? "text-[#5c5549] dark:text-[#d5cbba]" : "text-[#bfb4a0] dark:text-[#5c5549]"
                }`}
              >
                ({userCount})
              </span>
            </button>
          </div>

          {/* Search Input & Refresh Button (Right-aligned on PC, full-width on mobile) */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {/* Fuzzy Search Input */}
            <div className="relative flex-1 sm:w-64 md:w-72">
              <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[#78716c] dark:text-zinc-500">
                <Search className="w-3.5 h-3.5 shrink-0" />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                disabled={loadingPolicies}
                placeholder="Search policies..."
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                className="w-full pl-8 pr-8 py-1.5 rounded-lg bg-[#faf5ec] dark:bg-[#f5eedf] border border-[#1c1917] dark:border-black text-[#1c1917] dark:text-[#1c1917] placeholder-[#8c8273] dark:placeholder-[#78716c] text-xs font-mono focus:outline-none focus:border-black dark:focus:border-black focus:ring-1 focus:ring-black/25 dark:focus:ring-black/25 disabled:opacity-50 h-[36px] input-3d"
              />
              {searchQuery && !loadingPolicies && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-[#78716c] hover:text-[#1c1917] dark:text-zinc-500 dark:hover:text-zinc-950 transition-colors cursor-pointer"
                  title="Clear search"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <span
              className="inline-flex shrink-0"
              onMouseEnter={() => {
                isHoveringRefreshRef.current = true;
                setHoveredCooldownSnapshot(
                  cooldownRemaining > 0 ? cooldownRemaining : null,
                );
              }}
              onMouseLeave={() => {
                isHoveringRefreshRef.current = false;
                setHoveredCooldownSnapshot(null);
              }}
            >
              <button
                onClick={handleManualRefresh}
                disabled={loadingPolicies || isRevalidating || cooldownRemaining > 0}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono flex items-center gap-1.5 shrink-0 h-[36px] btn-3d-secondary ${
                  cooldownRemaining > 0
                    ? "bg-[#e8dfd0] text-[#78716c] dark:bg-zinc-800 dark:text-[#d5cbba] dark:border-black cursor-not-allowed opacity-85"
                    : "bg-[#faf5ec] hover:bg-[#e8dfd0] text-[#1c1917] hover:text-black dark:bg-zinc-950 dark:hover:bg-black dark:text-[#faf5ec] dark:hover:text-[#faf5ec] dark:border-black cursor-pointer"
                }`}
                title={
                  cooldownRemaining > 0
                    ? `Please wait ${hoveredCooldownSnapshot ?? cooldownRemaining}s before refreshing again`
                    : isRevalidating
                    ? "Refreshing policies..."
                    : "Refresh tracked policies"
                }
                aria-label={
                  cooldownRemaining > 0
                    ? `Refresh disabled, please wait ${hoveredCooldownSnapshot ?? cooldownRemaining} seconds`
                    : "Refresh tracked policies"
                }
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    loadingPolicies || isRevalidating ? "animate-spin" : ""
                  }`}
                />
                <span className="hidden xs:inline">
                  {cooldownRemaining > 0
                    ? `Refresh (${cooldownRemaining}s)`
                    : isRevalidating
                    ? "Refreshing..."
                    : "Refresh"}
                </span>
              </button>
            </span>
          </div>
        </div>

        {loadingPolicies ? (
          <div className="p-8 text-center rounded-xl panel card-3d dark:border-black dark:shadow-[4px_4px_0_0_#000000,5px_5px_0_0_#52525b] text-[#5c5549] dark:text-zinc-800 text-xs font-mono">
            <Loader2 className="w-5 h-5 animate-spin text-[#5c5549] dark:text-zinc-800 mx-auto mb-2" />
            <span>Loading tracked policies...</span>
          </div>
        ) : policies.length === 0 ? (
          <div className="p-8 text-center rounded-xl panel card-3d dark:border-black dark:shadow-[4px_4px_0_0_#000000,5px_5px_0_0_#52525b] space-y-2">
            <Database className="w-6 h-6 text-[#78716c] dark:text-zinc-700 mx-auto" />
            <p className="text-xs text-[#5c5549] dark:text-zinc-900 font-mono">
              No policies tracked yet
            </p>
            <p className="text-[11px] text-[#78716c] dark:text-zinc-700">
              Submit a public URL above to create your first version baseline.
            </p>
          </div>
        ) : tabPolicies.length === 0 ? (
          <div className="p-8 text-center rounded-xl panel card-3d dark:border-black dark:shadow-[4px_4px_0_0_#000000,5px_5px_0_0_#52525b] space-y-2 font-mono">
            <Database className="w-6 h-6 text-[#78716c] dark:text-zinc-700 mx-auto mb-1" />
            <p className="text-xs text-[#1c1917] dark:text-zinc-950 font-medium">
              {policyTab === "user"
                ? "No user-maintained policies tracked yet"
                : "No system-maintained policies tracked yet"}
            </p>
            <p className="text-[11px] text-[#78716c] dark:text-zinc-700 max-w-sm mx-auto">
              {policyTab === "user"
                ? "Use the 'Paste Text' tab above to audit an internal agreement or bypass strict bot challenges."
                : "Submit a public URL above or discover verified company policies to begin tracking."}
            </p>
          </div>
        ) : filteredPolicies.length === 0 ? (
          <div className="p-8 text-center rounded-xl panel card-3d dark:border-black dark:shadow-[4px_4px_0_0_#000000,5px_5px_0_0_#52525b] space-y-3 font-mono">
            <div className="w-10 h-10 rounded-full bg-[#faf5ec] dark:bg-[#f5eedf] border border-[#d5cbba] dark:border-black flex items-center justify-center mx-auto text-[#78716c] dark:text-[#5c5549]">
              <Search className="w-4 h-4" />
            </div>
            <div className="space-y-1">
              <p className="text-xs text-[#1c1917] dark:text-zinc-950 font-medium">
                No {policyTab === "user" ? "user-maintained" : "system-maintained"} policies match &ldquo;{searchQuery}&rdquo;
              </p>
              <p className="text-[11px] text-[#78716c] dark:text-zinc-700">
                Try searching by company name, URL, or agreement type.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearSearch}
              className="px-3 py-1.5 rounded-md bg-[#faf5ec] hover:bg-[#e8dfd0] text-[#1c1917] dark:bg-zinc-950 dark:hover:bg-black dark:text-[#faf5ec] dark:hover:text-[#faf5ec] dark:border-black text-xs cursor-pointer btn-3d-secondary"
            >
              Clear search filter
            </button>
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Table View */}
            <div className="hidden md:block table-3d rounded-xl dark:border-black dark:shadow-[4px_4px_0_0_#000000,5px_5px_0_0_#52525b]">
              <div className="w-full rounded-[11px]">
                <table className="w-full text-xs font-mono border-separate border-spacing-0">
                  <thead className="text-[#1c1917] dark:text-[#faf5ec] uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="py-3 px-4 text-center w-[44%] bg-[#e8dfd0] dark:bg-zinc-950 border-b border-[#1c1917] rounded-tl-[11px] dark:border-black">
                        Policy Document
                      </th>
                      <th className="py-3 px-3 text-center w-[20%] bg-[#e8dfd0] dark:bg-zinc-950 border-b border-[#1c1917] dark:border-black">
                        Canonical URL
                      </th>
                      <th className="py-3 px-3 text-center whitespace-nowrap bg-[#e8dfd0] dark:bg-zinc-950 border-b border-[#1c1917] dark:border-black">
                        Risk Assessment
                      </th>
                      <th className="py-3 px-3 text-center whitespace-nowrap bg-[#e8dfd0] dark:bg-zinc-950 border-b border-[#1c1917] dark:border-black">
                        Last Checked
                      </th>
                      <th className="py-3 px-4 text-center whitespace-nowrap bg-[#e8dfd0] dark:bg-zinc-950 border-b border-[#1c1917] rounded-tr-[11px] dark:border-black">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="[&>tr:not(:first-child)>td]:border-t [&>tr:not(:first-child)>td]:border-[#bfb4a0] dark:[&>tr:not(:first-child)>td]:border-[#9c8f78] [&>tr:last-child>td:first-child]:rounded-bl-[11px] [&>tr:last-child>td:last-child]:rounded-br-[11px]">
                    {paginatedPolicies.map((pol) => {
                      const formattedDate = formatLocalDate(
                        pol.last_checked_at,
                      );
                      const analysis = pol.latest_analysis;
                      const { score, level } = getRiskTier(analysis);
                      const isFb =
                        analysis?.model_id === "deterministic-fallback";

                      return (
                        <tr
                          key={pol.id}
                          className="hover:bg-[#fffdf7] dark:hover:bg-[#f5eedf]/85 transition-colors"
                        >
                          <td className="py-3.5 px-4 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <Link
                                to={`/policies/${pol.id}`}
                                className="font-medium text-[#1c1917] dark:text-zinc-950 hover:text-black dark:hover:text-black transition-colors block text-xs line-clamp-2"
                                title={pol.title || "Policy Document"}
                              >
                                {pol.title || "Policy Document"}
                              </Link>
                              {pol.provenance === "archive" ? (
                                <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono bg-blue-500/10 dark:bg-blue-100 border border-blue-300 dark:border-blue-500 text-blue-800 dark:text-blue-950">
                                  Archive
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-[#78716c] dark:text-zinc-700 text-center max-w-[180px] lg:max-w-xs truncate">
                            {(() => {
                              const safeUrl = getSafeHref(pol.canonical_url);
                              if (safeUrl && safeUrl.startsWith("/")) {
                                return (
                                  <Link
                                    to={safeUrl}
                                    className="hover:text-[#1c1917] dark:hover:text-black transition-colors inline-flex items-center gap-1.5 max-w-full text-[11px] truncate"
                                    title={pol.canonical_url}
                                  >
                                    <span className="truncate">
                                      {pol.canonical_url}
                                    </span>
                                  </Link>
                                );
                              }
                              if (safeUrl) {
                                return (
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="hover:text-[#1c1917] dark:hover:text-black transition-colors inline-flex items-center gap-1.5 max-w-full text-[11px] truncate group"
                                    title={pol.canonical_url}
                                  >
                                    <span className="truncate">
                                      {pol.canonical_url}
                                    </span>
                                    <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity" />
                                  </a>
                                );
                              }
                              return <span className="truncate text-[11px]">{pol.canonical_url}</span>;
                            })()}
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap text-center">
                            {score !== null && score !== undefined ? (
                              <span
                                className={`inline-flex items-center justify-center gap-1 w-[154px] px-2 py-1 rounded-md text-[11px] font-mono font-medium whitespace-nowrap tabular-nums badge-3d ${
                                  level === "high"
                                    ? "bg-rose-500/10 dark:bg-rose-100 border border-rose-300 dark:border-rose-500 text-rose-800 dark:text-rose-950"
                                    : level === "elevated"
                                      ? "bg-amber-500/10 dark:bg-amber-100 border border-amber-300 dark:border-amber-500 text-amber-800 dark:text-amber-950"
                                      : level === "moderate"
                                        ? "bg-yellow-500/10 dark:bg-yellow-100 border border-yellow-300 dark:border-yellow-500 text-yellow-800 dark:text-yellow-950"
                                        : "bg-emerald-500/10 dark:bg-emerald-100 border border-emerald-300 dark:border-emerald-500 text-emerald-800 dark:text-emerald-950"
                                }`}
                              >
                                <span className="font-semibold">{score}</span>
                                <span className="text-[10px] text-[#78716c] dark:text-zinc-600 font-normal">
                                  /100
                                </span>
                                <span className="text-[#bfb4a0] dark:text-zinc-400 font-normal">
                                  ·
                                </span>
                                <span className="capitalize">
                                  {level ? `${level}` : "rated"}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center justify-center gap-1 w-[154px] px-2 py-1 rounded-md text-[11px] font-mono font-medium text-[#1c1917] dark:text-[#1c1917] bg-[#e8dfd0] dark:bg-[#f5eedf] border border-[#1c1917] dark:border-black whitespace-nowrap badge-3d">
                                <span>{isFb ? "Fallback" : "Pending"}</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-[#5c5549] dark:text-zinc-700 whitespace-nowrap text-center">
                            {formattedDate}
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <Link
                              to={`/policies/${pol.id}`}
                              className="group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1c1917] hover:bg-[#292524] text-[#faf5ec] hover:text-white dark:bg-zinc-950 dark:hover:bg-black dark:text-[#faf5ec] dark:hover:text-[#faf5ec] dark:border-black text-xs btn-3d-sm"
                            >
                              <span>Inspect</span>
                              <ChevronRight className="w-3.5 h-3.5 text-[#e5ddcf] group-hover:text-white dark:text-zinc-300 dark:group-hover:text-white transition-colors" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Dedicated 2x2 Grid View with final card centered in between */}
            <div className="md:hidden grid grid-cols-2 gap-3.5 sm:gap-4">
              {paginatedPolicies.map((pol, idx) => {
                const formattedDate = formatLocalDate(pol.last_checked_at);
                const shortDate = formatLocalDate(pol.last_checked_at, {
                  month: "short",
                  day: "numeric",
                });
                const analysis = pol.latest_analysis;
                const { score, level } = getRiskTier(analysis);
                const isFb = analysis?.model_id === "deterministic-fallback";
                const isFinalOdd =
                  idx === paginatedPolicies.length - 1 &&
                  paginatedPolicies.length % 2 === 1;

                return (
                  <div
                    key={pol.id}
                    className={`panel panel-hover card-3d-interactive dark:hover:bg-[#f2eadb] dark:border-black dark:shadow-[3px_3px_0_0_#000000,4px_4px_0_0_#52525b] rounded-xl p-3.5 sm:p-4.5 flex flex-col justify-between min-h-[195px] sm:min-h-[215px] text-xs ${
                      isFinalOdd
                        ? "col-span-2 w-full max-w-[calc(50%-0.4375rem)] sm:max-w-[calc(50%-0.5rem)] justify-self-center"
                        : ""
                    }`}
                  >
                    {/* Top: Title & URL */}
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="space-y-1 min-w-0 flex-1">
                          <Link
                            to={`/policies/${pol.id}`}
                            className="font-semibold text-[#1c1917] dark:text-zinc-950 hover:text-black dark:hover:text-black transition-colors text-[13px] sm:text-sm leading-snug break-words block"
                            title={pol.title || "Policy Document"}
                          >
                            {pol.title || "Policy Document"}
                          </Link>
                          {pol.provenance === "archive" ? (
                            <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-mono bg-blue-500/10 dark:bg-blue-100 border border-blue-300 dark:border-blue-500 text-blue-800 dark:text-blue-950">
                              Public Archive
                            </span>
                          ) : null}
                        </div>
                        <Link
                          to={`/policies/${pol.id}`}
                          className="text-[#78716c] dark:text-zinc-600 hover:text-[#1c1917] dark:hover:text-black p-0.5 shrink-0 mt-0.5"
                          aria-label="Inspect policy"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>

                      <div className="text-[#78716c] dark:text-zinc-700 font-mono text-[11px] truncate">
                        {(() => {
                          const safeUrl = getSafeHref(pol.canonical_url);
                          if (safeUrl && safeUrl.startsWith("/")) {
                            return (
                              <Link
                                to={safeUrl}
                                className="truncate hover:text-[#1c1917] dark:hover:text-black transition-colors block"
                                title={pol.canonical_url}
                              >
                                {pol.canonical_url}
                              </Link>
                            );
                          }
                          if (safeUrl) {
                            return (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="truncate hover:text-[#1c1917] dark:hover:text-black transition-colors inline-flex items-center gap-1 max-w-full group"
                                title={pol.canonical_url}
                              >
                                <span className="truncate">{pol.canonical_url}</span>
                                <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity" />
                              </a>
                            );
                          }
                          return <span className="truncate">{pol.canonical_url}</span>;
                        })()}
                      </div>
                    </div>

                    {/* Bottom: Score pill + Date + Action Button */}
                    <div className="pt-3 mt-3 border-t border-[#d5cbba]/60 dark:border-[#d5cbba] space-y-2.5">
                      <div className="flex items-center justify-between gap-1">
                        {score !== null && score !== undefined ? (
                          <span
                            className={`inline-flex items-center justify-center gap-0.5 min-w-[60px] px-1.5 py-0.5 rounded-md text-[11px] font-mono font-medium tabular-nums badge-3d ${
                              level === "high"
                                ? "bg-rose-500/10 dark:bg-rose-100 border border-rose-300 dark:border-rose-500 text-rose-800 dark:text-rose-950"
                                : level === "elevated"
                                  ? "bg-amber-500/10 dark:bg-amber-100 border border-amber-300 dark:border-amber-500 text-amber-800 dark:text-amber-950"
                                  : level === "moderate"
                                    ? "bg-yellow-500/10 dark:bg-yellow-100 border border-yellow-300 dark:border-yellow-500 text-yellow-800 dark:text-yellow-950"
                                    : "bg-emerald-500/10 dark:bg-emerald-100 border border-emerald-300 dark:border-emerald-500 text-emerald-800 dark:text-emerald-950"
                            }`}
                          >
                            <span>{score}</span>
                            <span className="text-[#78716c] dark:text-zinc-600 font-normal">/100</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center gap-1 min-w-[60px] px-1.5 py-0.5 rounded-md text-[11px] font-mono text-[#1c1917] dark:text-[#1c1917] bg-[#e8dfd0] dark:bg-[#f5eedf] border border-[#1c1917] dark:border-black badge-3d">
                            <span>{isFb ? "Fallback" : "Pending"}</span>
                          </span>
                        )}

                        <span
                          className="text-[11px] font-mono text-[#78716c] dark:text-zinc-700 flex items-center gap-1"
                          title={formattedDate}
                        >
                          <Clock className="w-3 h-3 text-[#78716c] dark:text-zinc-600 shrink-0" />
                          <span>{shortDate}</span>
                        </span>
                      </div>

                      <Link
                        to={`/policies/${pol.id}`}
                        className="group w-full py-2 px-3 rounded-lg bg-[#1c1917] hover:bg-[#292524] active:bg-black dark:bg-zinc-950 dark:hover:bg-black dark:active:bg-black text-[#faf5ec] hover:text-white dark:text-[#faf5ec] dark:hover:text-[#faf5ec] dark:border-black text-xs font-mono font-medium flex items-center justify-center gap-1 btn-3d-sm"
                      >
                        <span>Inspect</span>
                        <ChevronRight className="w-3.5 h-3.5 text-[#e5ddcf] group-hover:text-white dark:text-zinc-300 dark:group-hover:text-white transition-colors" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Controls - Centered cleanly without an outside box */}
            {filteredPolicies.length > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6 pt-3 pb-1 text-xs font-mono">
                <div className="text-[#1c1917] dark:text-zinc-200 text-center sm:text-left">
                  <span>
                    Showing{" "}
                    {startIndex + 1 === endIndex ? (
                      <span className="text-black dark:text-zinc-100 font-semibold">{endIndex}</span>
                    ) : (
                      <>
                        <span className="text-black dark:text-zinc-100 font-semibold">{startIndex + 1}</span>
                        &ndash;
                        <span className="text-black dark:text-zinc-100 font-semibold">{endIndex}</span>
                      </>
                    )}{" "}
                    of{" "}
                    <span className="text-black dark:text-zinc-100 font-semibold">
                      {filteredPolicies.length}
                    </span>{" "}
                    {filteredPolicies.length === 1 ? "policy" : "policies"}
                  </span>
                  {searchQuery && (
                    <span className="text-[#292524] dark:text-zinc-300 text-[11px] block sm:inline sm:ml-1.5">
                      (filtered from {policies.length} total)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handlePageChange(Math.max(1, safeCurrentPage - 1))}
                    disabled={safeCurrentPage <= 1}
                    className="px-2.5 py-1.5 rounded-md bg-[#faf5ec] hover:bg-[#e8dfd0] text-[#1c1917] hover:text-black dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] dark:active:bg-[#dcd2c0] dark:text-[#1c1917] dark:hover:text-black text-xs font-mono cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 btn-3d-sm dark:border-black dark:shadow-[2px_2px_0_0_#000000,2.5px_2.5px_0_0_#52525b]"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {getVisiblePages().map((page) => (
                      <button
                        key={page}
                        type="button"
                        onClick={() => handlePageChange(page)}
                        className={`min-w-[30px] h-[28px] rounded-md text-xs font-mono cursor-pointer flex items-center justify-center ${
                          page === safeCurrentPage
                            ? "bg-[#1c1917] text-[#faf5ec] dark:bg-zinc-950 dark:text-[#faf5ec] font-bold border border-[#1c1917] dark:border-black btn-3d-sm-primary dark:shadow-[2px_2px_0_0_#52525b]"
                            : "bg-[#faf5ec] hover:bg-[#e8dfd0] text-[#1c1917] hover:text-black dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] dark:text-[#1c1917] dark:hover:text-black btn-3d-sm dark:border-black dark:shadow-[2px_2px_0_0_#000000,2.5px_2.5px_0_0_#52525b]"
                        }`}
                        aria-label={`Page ${page}`}
                        aria-current={
                          page === safeCurrentPage ? "page" : undefined
                        }
                      >
                        {page}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handlePageChange(Math.min(totalPages, safeCurrentPage + 1))
                    }
                    disabled={safeCurrentPage >= totalPages}
                    className="px-2.5 py-1.5 rounded-md bg-[#faf5ec] hover:bg-[#e8dfd0] text-[#1c1917] hover:text-black dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] dark:active:bg-[#dcd2c0] dark:text-[#1c1917] dark:hover:text-black text-xs font-mono cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 btn-3d-sm dark:border-black dark:shadow-[2px_2px_0_0_#000000,2.5px_2.5px_0_0_#52525b]"
                    aria-label="Next page"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Legal Disclaimer Box */}
      <section
        aria-label="Legal Disclaimer & Transparency Notice"
        className="p-3.5 sm:p-4 rounded-xl bg-[#faf5ec] dark:bg-[#e8dfd0] border border-[#1c1917] dark:border-black shadow-[3px_3px_0_0_#1c1917] dark:shadow-[3px_3px_0_0_#000000,4px_4px_0_0_#52525b] text-[11px] text-[#443e35] dark:text-[#443e35] leading-relaxed space-y-1.5 font-mono"
      >
        <div className="flex items-center gap-2 text-[#1c1917] dark:text-[#1c1917] font-semibold uppercase tracking-wider text-[10px]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#5c5549] dark:text-[#1c1917] shrink-0" />
          <span>Legal Disclaimer &amp; Transparency Notice</span>
        </div>
        <p>
          EasyFinePrint is an automated legal agreement monitoring tool and
          does not constitute formal legal counsel, statutory certification,
          or attorney representation. Risk scores, clause severity
          classifications, and baseline assessments are computed via
          deterministic sequence diffing and semantic evaluation grounded
          strictly in verbatim public source text. Users should consult
          licensed legal counsel for binding contractual matters.
        </p>
      </section>

      {/* Discovery Modal */}
      <DiscoveryModal
        isOpen={isDiscoveryOpen}
        onClose={() => setIsDiscoveryOpen(false)}
        onSelectUrl={handleSelectDiscoveryUrl}
      />
    </div>
  );
}
