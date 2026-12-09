import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  ExternalLink,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Info,
  Shield,
  X,
  AlertCircle,
  Globe,
  GitCompare,
  History,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatLocalDate } from '../lib/dateUtils';
import { getSafeHref } from '../lib/safeUrl';
import { expandChangesToSeparateHunks } from '../lib/textDiff';
import FindingCard from '../components/FindingCard';
import DiffViewer from '../components/DiffViewer';
import VersionHistory from '../components/VersionHistory';

export default function PolicyDetail() {
  const { id } = useParams();
  const [policy, setPolicy] = useState(null);
  const [snapshotsList, setSnapshotsList] = useState([]);
  const [snapshotCache, setSnapshotCache] = useState({});
  const [snapshotErrors, setSnapshotErrors] = useState({});
  const [history, setHistory] = useState([]);
  const [activeTab, setActiveTab] = useState('findings');
  const [selectedReportId, setSelectedReportId] = useState(null);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzingSeconds, setAnalyzingSeconds] = useState(0);
  const [snapshotLoadError, setSnapshotLoadError] = useState('');
  const [fullSourceError, setFullSourceError] = useState('');
  const [error, setError] = useState('');
  const [loadedId, setLoadedId] = useState(null);

  useEffect(() => {
    if (!analyzing) {
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => {
      setAnalyzingSeconds(Math.floor((Date.now() - start) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [analyzing]);

  const fetchPolicyBundle = useCallback(async (targetId) => {
    const [pData, hData, snapsData] = await Promise.all([
      api.getPolicy(targetId),
      api.getPolicyHistory(targetId),
      api.listSnapshots(targetId).catch(() => []),
    ]);
    const sData = pData.latest_snapshot_id
      ? await api.getSnapshot(targetId, pData.latest_snapshot_id)
      : null;
    return { pData, hData, snapsData, sData };
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const { pData, hData, snapsData, sData } = await fetchPolicyBundle(id);
      setPolicy(pData);
      setHistory(hData);
      setSnapshotsList(snapsData || []);
      if (sData?.id) {
        setSnapshotCache((prev) => ({ ...prev, [sData.id]: sData }));
      }
      setLoadedId(id);
    } catch (err) {
      setError(err.message || 'Failed to load policy');
      setLoadedId(id);
    } finally {
      setLoading(false);
    }
  }, [fetchPolicyBundle, id]);

  useEffect(() => {
    let active = true;
    const syncPolicy = async () => {
      try {
        const { pData, hData, snapsData, sData } = await fetchPolicyBundle(id);
        if (!active) return;
        setPolicy(pData);
        setHistory(hData);
        setSnapshotsList(snapsData || []);
        setSelectedReportId(null);
        setSelectedSnapshotId(null);
        setSnapshotLoadError('');
        setFullSourceError('');
        setSnapshotErrors({});
        if (sData?.id) {
          setSnapshotCache({ [sData.id]: sData });
        } else {
          setSnapshotCache({});
        }
        setError('');
      } catch (err) {
        if (active) {
          setError(err.message || 'Failed to load policy');
        }
      } finally {
        if (active) {
          setLoadedId(id);
          setLoading(false);
        }
      }
    };
    syncPolicy();
    return () => {
      active = false;
    };
  }, [fetchPolicyBundle, id]);

  const handleRecheck = async () => {
    setChecking(true);
    setCheckResult(null);
    try {
      const res = await api.checkPolicyUpdates(id);
      setCheckResult(res);
      await loadData();
      if (res.status === 'changed') {
        setSelectedReportId(null);
        setSelectedSnapshotId(null);
        setActiveTab('diff');
      }
    } catch (err) {
      setCheckResult({
        status: 'extraction_failed',
        message: err.message || 'Failed to check policy',
      });
    } finally {
      setChecking(false);
    }
  };

  const handleReanalyze = async () => {
    setAnalyzing(true);
    setCheckResult(null);
    setAnalyzingSeconds(0);
    try {
      const updated = await api.reanalyzePolicy(id);
      await loadData();
      setActiveTab('findings');
      if (updated?.reanalysis_status === 'skipped_unchanged') {
        setCheckResult({
          status: 'unchanged',
          message: 'Document text is unchanged. Preserved existing baseline score and findings.',
        });
      } else {
        setCheckResult({
          status: 'reanalyzed',
          message: 'Clause analysis and risk assessment refreshed successfully.',
        });
      }
    } catch (err) {
      setCheckResult({
        status: 'extraction_failed',
        message: err.message || 'Failed to re-analyze clauses',
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const analysis = policy?.latest_analysis;
  const latestSnapshotId = policy?.latest_snapshot_id || null;
  const latestSnapshot = latestSnapshotId ? snapshotCache[latestSnapshotId] || null : null;

  const diffReports = useMemo(() => {
    const serverReports = policy?.diff_reports;
    if (Array.isArray(serverReports) && serverReports.length > 0) {
      return serverReports;
    }
    if (analysis?.analysis_type === 'change') {
      return [
        {
          id: analysis.id,
          report_number: 1,
          policy_id: analysis.policy_id,
          old_snapshot_id: analysis.old_snapshot_id || null,
          new_snapshot_id: analysis.new_snapshot_id || latestSnapshotId,
          summary: analysis.summary || '',
          changes: analysis.changes || [],
          total_changes: (analysis.changes || []).length,
          additions: (analysis.changes || []).filter((c) => c.change_type === 'addition').length,
          removals: (analysis.changes || []).filter((c) => c.change_type === 'removal').length,
          modifications: (analysis.changes || []).filter((c) => c.change_type === 'modification').length,
          model_id: analysis.model_id,
          created_at: analysis.created_at,
          validation_status: analysis.validation_status,
          provenance: analysis.provenance || 'live',
        },
      ];
    }
    return [];
  }, [policy?.diff_reports, analysis, latestSnapshotId]);

  const selectedReport = useMemo(
    () => diffReports.find((r) => r.id === selectedReportId) || null,
    [diffReports, selectedReportId],
  );

  const snapshotVersionById = useMemo(() => {
    const map = {};
    for (const item of snapshotsList) {
      map[item.id] = item.version;
    }
    return map;
  }, [snapshotsList]);

  const reportOldId = selectedReport?.old_snapshot_id || null;
  const reportNewId = selectedReport?.new_snapshot_id || null;
  const reportOldSnap = reportOldId ? snapshotCache[reportOldId] || null : null;
  const reportNewSnap = reportNewId ? snapshotCache[reportNewId] || null : null;
  const reportOldText = reportOldSnap?.extracted_text || null;
  const reportNewText = reportNewSnap?.extracted_text || null;
  const reportOldError = reportOldId ? snapshotErrors[reportOldId] || '' : '';
  const reportNewError = reportNewId ? snapshotErrors[reportNewId] || '' : '';

  const snapshotInFlightRef = useRef(new Set());

  const ensureSnapshotsCached = useCallback(
    async (snapIds, onError) => {
      const missing = snapIds.filter(
        (sid) =>
          sid &&
          !snapshotCache[sid] &&
          !snapshotErrors[sid] &&
          !snapshotInFlightRef.current.has(sid),
      );
      if (missing.length === 0) return;

      missing.forEach((sid) => snapshotInFlightRef.current.add(sid));
      try {
        const results = await Promise.allSettled(missing.map((sid) => api.getSnapshot(id, sid)));
        const nextCache = {};
        const nextErrors = {};
        results.forEach((res, idx) => {
          const sid = missing[idx];
          if (res.status === 'fulfilled') {
            const snap = res.value;
            if (snap?.id) {
              nextCache[snap.id] = snap;
              if (!snap.extracted_text) {
                nextErrors[snap.id] = 'Stored snapshot contains no extracted text.';
              }
            }
          } else {
            nextErrors[sid] = res.reason?.message || 'Snapshot is not present in storage.';
          }
        });
        if (Object.keys(nextCache).length > 0) {
          setSnapshotCache((prev) => ({ ...prev, ...nextCache }));
        }
        if (Object.keys(nextErrors).length > 0) {
          setSnapshotErrors((prev) => ({ ...prev, ...nextErrors }));
          if (onError) {
            onError(Object.values(nextErrors)[0]);
          }
        }
      } finally {
        missing.forEach((sid) => snapshotInFlightRef.current.delete(sid));
      }
    },
    [id, snapshotCache, snapshotErrors],
  );

  // Load snapshots for the currently opened Diff Change Report
  useEffect(() => {
    if (activeTab !== 'diff' || !selectedReport) return;
    const needed = [reportOldId, reportNewId].filter(
      (sid) => sid && !snapshotCache[sid] && !snapshotErrors[sid],
    );
    if (needed.length === 0) return;

    let active = true;
    const loadReportSnaps = async () => {
      const results = await Promise.allSettled(needed.map((sid) => api.getSnapshot(id, sid)));
      if (!active) return;
      const nextCache = {};
      const nextErrors = {};
      results.forEach((res, idx) => {
        const sid = needed[idx];
        if (res.status === 'fulfilled') {
          const snap = res.value;
          if (snap?.id) {
            nextCache[snap.id] = snap;
            if (!snap.extracted_text) {
              nextErrors[snap.id] = 'Stored snapshot contains no extracted text.';
            }
          }
        } else {
          nextErrors[sid] = res.reason?.message || 'Snapshot is not present in storage.';
        }
      });
      if (Object.keys(nextCache).length > 0) {
        setSnapshotCache((prev) => ({ ...prev, ...nextCache }));
      }
      if (Object.keys(nextErrors).length > 0) {
        setSnapshotErrors((prev) => ({ ...prev, ...nextErrors }));
        setFullSourceError(Object.values(nextErrors)[0]);
      } else {
        setFullSourceError('');
      }
    };
    loadReportSnaps();
    return () => {
      active = false;
    };
  }, [activeTab, selectedReport, reportOldId, reportNewId, id, snapshotCache, snapshotErrors]);

  const displayedSnapshotId = selectedSnapshotId || latestSnapshotId;
  const displayedSnapshot = displayedSnapshotId ? snapshotCache[displayedSnapshotId] || null : null;

  // Load selected historical snapshot when viewing Source Text tab
  useEffect(() => {
    if (activeTab !== 'raw' || !displayedSnapshotId) return;
    if (snapshotCache[displayedSnapshotId] || snapshotErrors[displayedSnapshotId]) return;

    let active = true;
    const loadSelectedSnap = async () => {
      try {
        const snap = await api.getSnapshot(id, displayedSnapshotId);
        if (!active) return;
        setSnapshotLoadError('');
        if (snap?.id) {
          setSnapshotCache((prev) => ({ ...prev, [snap.id]: snap }));
        }
      } catch (err) {
        if (active) {
          const msg = err.message || 'Historical snapshot is not present in storage.';
          setSnapshotErrors((prev) => ({ ...prev, [displayedSnapshotId]: msg }));
          setSnapshotLoadError(msg);
        }
      }
    };
    loadSelectedSnap();
    return () => {
      active = false;
    };
  }, [activeTab, displayedSnapshotId, id, snapshotCache, snapshotErrors]);

  const handleViewSnapshotFromLog = (targetSnapId) => {
    setSnapshotLoadError('');
    setSelectedSnapshotId(targetSnapId || latestSnapshotId);
    setActiveTab('raw');
  };

  if (loading || loadedId !== id) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-20 text-center space-y-2 font-mono">
        <Loader2 className="w-6 h-6 animate-spin text-[#5c5549] dark:text-zinc-400 mx-auto" />
        <p className="text-xs text-[#78716c] dark:text-zinc-500">Loading policy snapshot &amp; recent changes...</p>
      </div>
    );
  }

  if (error || !policy) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-3 font-mono">
        <div className="p-3.5 rounded-lg bg-rose-500/10 dark:bg-rose-950/40 border border-rose-500/30 dark:border-rose-900/60 text-rose-800 dark:text-rose-300 text-xs break-words">
          {error || 'Policy not found'}
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs text-[#5c5549] hover:text-[#1c1917] dark:text-zinc-400 dark:hover:text-zinc-200 py-2 px-3 rounded-lg bg-[#f5eedf] dark:bg-zinc-900 btn-3d-secondary"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to dashboard
        </Link>
      </div>
    );
  }

  const findings = analysis?.findings || [];
  const isFallback = analysis?.model_id === 'deterministic-fallback';
  const isUserProvided =
    policy?.provenance === 'user_pasted' ||
    analysis?.provenance === 'user_pasted' ||
    latestSnapshot?.extractor === 'user_pasted' ||
    latestSnapshot?.provenance === 'user_pasted';
  const isArchived =
    policy?.provenance === 'archive' ||
    analysis?.provenance === 'archive' ||
    latestSnapshot?.extractor === 'archive' ||
    latestSnapshot?.provenance === 'archive';

  return (
    <div className="max-w-5xl mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-[#5c5549] hover:text-[#1c1917] active:text-[#1c1917] dark:text-zinc-400 dark:hover:text-zinc-200 dark:active:text-white transition-colors py-1.5 active:scale-95 self-start"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Tracked Policies</span>
        </Link>

        {/* Action Controls - side by side on mobile */}
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 w-full sm:w-auto">
          <button
            onClick={handleReanalyze}
            disabled={analyzing || checking}
            className="w-full sm:w-auto px-1.5 min-[360px]:px-2.5 sm:px-3.5 py-2.5 sm:py-1.5 rounded-lg bg-[#faf5ec] hover:bg-[#ece5d8] active:bg-[#ded6c6] dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white dark:active:bg-zinc-700 text-[#1c1917] dark:text-zinc-200 font-medium font-mono flex items-center justify-center gap-1 min-[360px]:gap-1.5 disabled:opacity-50 cursor-pointer min-h-[42px] sm:min-h-0 btn-3d-secondary"
            title="Re-run deep semantic single-pass clause analysis across the entire policy"
          >
            {analyzing ? (
              <>
                <Loader2 className="w-3 h-3 min-[360px]:w-3.5 min-[360px]:h-3.5 animate-spin text-[#5c5549] dark:text-zinc-400 shrink-0" />
                <span className="text-[10px] min-[360px]:text-[11px] sm:text-xs whitespace-nowrap">Analyzing...</span>
              </>
            ) : (
              <>
                <Shield className="w-3 h-3 min-[360px]:w-3.5 min-[360px]:h-3.5 text-[#5c5549] dark:text-zinc-400 shrink-0" />
                <span className="text-[10px] min-[360px]:text-[11px] sm:text-xs whitespace-nowrap">Re-analyze Clauses</span>
              </>
            )}
          </button>

          <button
            onClick={handleRecheck}
            disabled={checking || analyzing}
            className="w-full sm:w-auto px-1.5 min-[360px]:px-2.5 sm:px-4 py-2.5 sm:py-1.5 rounded-lg bg-[#1c1917] hover:bg-[#292524] active:bg-[#0c0a09] text-[#faf5ec] dark:bg-zinc-100 dark:hover:bg-white dark:active:bg-zinc-200 dark:text-zinc-950 border border-[#1c1917] dark:border-zinc-300 font-medium font-mono flex items-center justify-center gap-1 min-[360px]:gap-1.5 disabled:opacity-50 cursor-pointer min-h-[42px] sm:min-h-0 btn-3d-primary"
          >
            {checking ? (
              <>
                <Loader2 className="w-3 h-3 min-[360px]:w-3.5 min-[360px]:h-3.5 animate-spin shrink-0" />
                <span className="text-[10px] min-[360px]:text-[11px] sm:text-xs whitespace-nowrap">Fetching...</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3 h-3 min-[360px]:w-3.5 min-[360px]:h-3.5 shrink-0" />
                <span className="text-[10px] min-[360px]:text-[11px] sm:text-xs whitespace-nowrap">Check for Updates</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Recheck / Reanalyze Alert Banner */}
      {checkResult && (
        <div
          className={`p-3.5 rounded-lg border flex items-start justify-between gap-3 text-xs font-mono break-words ${
            checkResult.status === 'unchanged' || checkResult.status === 'reanalyzed'
              ? 'bg-[#f5eedf] border-[#d5cbba] text-[#1c1917] dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300'
              : checkResult.status === 'changed'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-900/50 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:bg-rose-950/30 dark:border-rose-900/50 dark:text-rose-300'
          }`}
        >
          <div className="flex items-start gap-2">
            {(checkResult.status === 'unchanged' || checkResult.status === 'reanalyzed') && (
              <CheckCircle2 className="w-4 h-4 text-[#5c5549] dark:text-zinc-400 shrink-0 mt-0.5" />
            )}
            {checkResult.status === 'changed' && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />}
            {checkResult.status === 'extraction_failed' && <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />}
            <div>
              <span className="font-semibold uppercase tracking-wider text-[11px]">
                {checkResult.status.replace('_', ' ')}:
              </span>{' '}
              <span className="leading-relaxed">{checkResult.message}</span>
            </div>
          </div>
          <button
            onClick={() => setCheckResult(null)}
            className="text-[#78716c] hover:text-[#1c1917] dark:text-zinc-500 dark:hover:text-zinc-300 p-1 -mr-1 -mt-1 rounded cursor-pointer min-w-[28px] min-h-[28px] flex items-center justify-center shrink-0"
            aria-label="Dismiss alert"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Real-time Single-Pass Analyzing Banner */}
      {analyzing && (
        <div className="p-4 rounded-xl panel card-3d space-y-2.5 font-mono text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[#1c1917] dark:text-zinc-200">
            <span className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#5c5549] dark:text-zinc-400 shrink-0" />
              <span>Evaluating policy clauses with Gemma 4...</span>
            </span>
            <span className="font-semibold text-[#1c1917] dark:text-zinc-300 bg-[#faf5ec] dark:bg-zinc-900 border border-[#d5cbba] dark:border-zinc-800 px-2 py-0.5 rounded self-end sm:self-auto">
              {analyzingSeconds}s
            </span>
          </div>
          <div className="flex flex-col xs:flex-row xs:items-center justify-between gap-1 text-[11px] text-[#78716c] dark:text-zinc-500">
            <span>Model: gemma-4-26b-a4b-it &middot; Source quote verification active</span>
            <span>Realistic estimate: ~20-25s</span>
          </div>
          <div className="w-full bg-[#faf5ec] dark:bg-zinc-900 h-2 rounded-full overflow-hidden border border-[#d5cbba] dark:border-zinc-800">
            <div
              className="bg-[#1c1917] dark:bg-zinc-200 h-full transition-all duration-300"
              style={{ width: `${Math.min(95, Math.max(6, (analyzingSeconds / 25) * 100))}%` }}
            />
          </div>
        </div>
      )}

      {/* Policy Meta Panel */}
      <div className="panel card-3d rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1 min-w-0 max-w-full">
            <h1 className="text-lg sm:text-xl font-bold text-[#1c1917] dark:text-zinc-100 tracking-tight leading-snug">
              {policy.title || 'Policy Document'}
            </h1>
            {(() => {
              const safeUrl = getSafeHref(policy.canonical_url);
              if (safeUrl && safeUrl.startsWith('/')) {
                return (
                  <Link
                    to={safeUrl}
                    className="text-xs font-mono text-[#5c5549] hover:text-[#1c1917] dark:text-zinc-400 dark:hover:text-white transition-colors inline-flex items-center gap-1 max-w-full"
                  >
                    <span className="truncate break-all">{policy.canonical_url}</span>
                  </Link>
                );
              }
              if (safeUrl) {
                return (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-mono text-[#5c5549] hover:text-[#1c1917] dark:text-zinc-400 dark:hover:text-white transition-colors inline-flex items-center gap-1 max-w-full group"
                  >
                    <span className="truncate break-all">{policy.canonical_url}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity" />
                  </a>
                );
              }
              return <span className="text-xs font-mono text-[#5c5549] dark:text-zinc-400 truncate break-all">{policy.canonical_url}</span>;
            })()}
          </div>

          <div className="flex items-center gap-2 flex-wrap text-xs font-mono shrink-0">
            <span className="px-2 py-0.5 rounded bg-[#faf5ec] dark:bg-zinc-900 border border-[#d5cbba] dark:border-zinc-800 text-[#5c5549] dark:text-zinc-400 flex items-center gap-1">
              <Clock className="w-3 h-3 text-[#78716c] dark:text-zinc-500 shrink-0" />
              <span>{formatLocalDate(policy.last_checked_at)}</span>
            </span>

            <span className="px-2 py-0.5 rounded bg-emerald-500/10 dark:bg-emerald-950/40 border border-emerald-500/30 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-400">
              Active baseline
            </span>

            {isArchived && (
              <span className="px-2 py-0.5 rounded bg-sky-500/10 dark:bg-blue-950/40 border border-sky-500/30 dark:border-blue-900/50 text-sky-800 dark:text-blue-300">
                Archived Snapshot
              </span>
            )}
          </div>
        </div>

        {/* User-Provided Content Warning Notice */}
        {isUserProvided && (
          <div className="p-3 rounded-lg bg-amber-500/10 dark:bg-amber-950/30 border border-amber-500/30 dark:border-amber-900/60 text-amber-900 dark:text-amber-300 text-xs font-mono flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <span className="font-semibold uppercase tracking-wider text-[11px] text-amber-900 dark:text-amber-200">
                User-Provided Ingestion Notice
              </span>
              <p className="text-amber-800/90 dark:text-amber-300/90 leading-relaxed text-[11px]">
                This policy baseline was provided via direct text paste. Findings, scores, and future diffs reflect user-submitted content and may not represent the complete official agreement.
              </p>
            </div>
          </div>
        )}

        {/* Public Web Archive Record Notice */}
        {isArchived && (
          <div className="p-3 rounded-lg bg-sky-500/10 dark:bg-blue-950/30 border border-sky-500/30 dark:border-blue-900/60 text-sky-900 dark:text-blue-300 text-xs font-mono flex items-start gap-2.5">
            <Globe className="w-4 h-4 text-sky-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <span className="font-semibold uppercase tracking-wider text-[11px] text-sky-900 dark:text-blue-200">
                Public Web Archive Record
              </span>
              <p className="text-sky-800/90 dark:text-blue-300/90 leading-relaxed text-[11px]">
                Live fetch was restricted by the origin website; document was retrieved from a verified public snapshot via the Internet Archive Wayback Machine.
              </p>
            </div>
          </div>
        )}

        {/* Consumer Risk Score & Clause Metrics Card */}
        {analysis && (
          <div className="p-4 rounded-xl bg-[#faf5ec] dark:bg-zinc-950/80 card-3d-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 flex-1">
              <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 sm:gap-3">
              {(() => {
                const riskLevel =
                  (analysis.risk_level || '').toLowerCase() ||
                  (analysis.risk_score > 74
                    ? 'high'
                    : analysis.risk_score > 55
                    ? 'elevated'
                    : analysis.risk_score > 30
                    ? 'moderate'
                    : analysis.risk_score !== null && analysis.risk_score !== undefined
                    ? 'low'
                    : null);

                return (
                  <>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[10px] font-mono uppercase text-[#78716c] dark:text-zinc-500 font-semibold tracking-wider">
                        Consumer Risk Score
                      </span>
                      <div className="flex items-baseline gap-1.5 mt-0.5">
                        {analysis.risk_score !== null && analysis.risk_score !== undefined ? (
                          <>
                            <span
                              className={`text-2xl sm:text-3xl font-bold font-mono ${
                                riskLevel === 'high'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : riskLevel === 'elevated'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : riskLevel === 'moderate'
                                  ? 'text-yellow-600 dark:text-yellow-400'
                                  : riskLevel === 'low'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-[#78716c] dark:text-zinc-400'
                              }`}
                            >
                              {analysis.risk_score}
                            </span>
                            <span className="text-xs font-mono text-[#78716c] dark:text-zinc-500">/ 100</span>
                          </>
                        ) : (
                          <span className="text-sm font-semibold font-mono text-amber-700 dark:text-amber-400/90 py-1">
                            Unrated (Fallback)
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Mobile badge indicator */}
                    <div className="sm:hidden shrink-0">
                      <span
                        className={`inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase tracking-wider ${
                          riskLevel === 'high'
                            ? 'bg-rose-500/10 dark:bg-rose-950/60 border border-rose-500/30 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                            : riskLevel === 'elevated'
                            ? 'bg-amber-500/10 dark:bg-amber-950/60 border border-amber-500/30 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                            : riskLevel === 'moderate'
                            ? 'bg-yellow-500/10 dark:bg-yellow-950/50 border border-yellow-500/30 dark:border-yellow-800 text-yellow-800 dark:text-yellow-300'
                            : riskLevel === 'low'
                            ? 'bg-emerald-500/10 dark:bg-emerald-950/50 border border-emerald-500/30 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                            : 'bg-[#ece5d8] dark:bg-zinc-900 border border-[#d5cbba] dark:border-zinc-800 text-[#5c5549] dark:text-zinc-400'
                        }`}
                      >
                        {riskLevel ? `${riskLevel} concern` : 'Pending'}
                      </span>
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="hidden sm:block h-9 w-px bg-[#d5cbba] dark:bg-zinc-800 shrink-0" />

            <div className="space-y-1.5 flex-1 min-w-0">
              {(() => {
                const riskLevel =
                  (analysis.risk_level || '').toLowerCase() ||
                  (analysis.risk_score > 74
                    ? 'high'
                    : analysis.risk_score > 55
                    ? 'elevated'
                    : analysis.risk_score > 30
                    ? 'moderate'
                    : analysis.risk_score !== null && analysis.risk_score !== undefined
                    ? 'low'
                    : null);

                return (
                  <>
                    <div className="hidden sm:flex items-center gap-2">
                      <span
                        className={`inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase tracking-wider ${
                          riskLevel === 'high'
                            ? 'bg-rose-500/10 dark:bg-rose-950/60 border border-rose-500/30 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                            : riskLevel === 'elevated'
                            ? 'bg-amber-500/10 dark:bg-amber-950/60 border border-amber-500/30 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                            : riskLevel === 'moderate'
                            ? 'bg-yellow-500/10 dark:bg-yellow-950/50 border border-yellow-500/30 dark:border-yellow-800 text-yellow-800 dark:text-yellow-300'
                            : riskLevel === 'low'
                            ? 'bg-emerald-500/10 dark:bg-emerald-950/50 border border-emerald-500/30 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                            : 'bg-[#ece5d8] dark:bg-zinc-900 border border-[#d5cbba] dark:border-zinc-800 text-[#5c5549] dark:text-zinc-400'
                        }`}
                      >
                        {riskLevel ? `${riskLevel} concern` : 'Evaluation pending'}
                      </span>
                      <span className="text-xs text-[#5c5549] dark:text-zinc-400 font-mono">
                        {findings.length} clause{findings.length === 1 ? '' : 's'} flagged
                      </span>
                    </div>

                    <div className="sm:hidden text-xs text-[#5c5549] dark:text-zinc-400 font-mono">
                      {findings.length} clause{findings.length === 1 ? '' : 's'} flagged
                    </div>

                    {/* Progress Bar (fluid on mobile, fixed width on desktop) */}
                    <div className="w-full sm:w-48 h-2 sm:h-1.5 rounded-full bg-[#ece5d8] dark:bg-zinc-900 border border-[#d5cbba] dark:border-zinc-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${
                          riskLevel === 'high'
                            ? 'bg-rose-500'
                            : riskLevel === 'elevated'
                            ? 'bg-amber-500'
                            : riskLevel === 'moderate'
                            ? 'bg-yellow-500'
                            : riskLevel === 'low'
                            ? 'bg-emerald-500'
                            : 'bg-[#d5cbba] dark:bg-zinc-800'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(8, analysis.risk_score || 8))}%` }}
                      />
                    </div>
                  </>
                );
              })()}
            </div>
            </div>

            {/* Severity Distribution Pills */}
            <div className="grid grid-cols-3 sm:flex items-center gap-1.5 sm:gap-2 text-[11px] font-mono text-center">
              <span className="px-2 py-1 sm:py-0.5 rounded bg-rose-500/10 dark:bg-rose-950/40 border border-rose-500/30 dark:border-rose-900/60 text-rose-800 dark:text-rose-300 badge-3d">
                {findings.filter((f) => f.severity === 'high').length} High
              </span>
              <span className="px-2 py-1 sm:py-0.5 rounded bg-amber-500/10 dark:bg-amber-950/40 border border-amber-500/30 dark:border-amber-900/60 text-amber-800 dark:text-amber-300 badge-3d">
                {findings.filter((f) => f.severity === 'medium').length} Med
              </span>
              <span className="px-2 py-1 sm:py-0.5 rounded bg-[#ece5d8] dark:bg-zinc-900 border border-[#d5cbba] dark:border-zinc-800 text-[#5c5549] dark:text-zinc-400 badge-3d">
                {findings.filter((f) => f.severity === 'low').length} Low
              </span>
            </div>
          </div>
        )}

        {/* Fallback Mode Notice if applicable */}
        {isFallback && (
          <div className="p-3.5 rounded-lg bg-amber-500/10 dark:bg-amber-950/20 border border-amber-500/30 dark:border-amber-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono text-amber-800 dark:text-amber-300/90">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                Policy was indexed in fallback mode. Click <strong>Re-analyze Clauses</strong> above to run deep Gemma evaluation.
              </span>
            </div>
            <button
              onClick={handleReanalyze}
              disabled={analyzing}
              className="w-full sm:w-auto px-3.5 py-2 sm:py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 active:bg-amber-500/40 text-amber-900 dark:text-amber-200 border border-amber-500/40 text-xs sm:text-[11px] cursor-pointer whitespace-nowrap min-h-[36px] sm:min-h-0 flex items-center justify-center btn-3d-sm"
            >
              Analyze Now
            </button>
          </div>
        )}

        {/* Executive Summary */}
        {analysis?.summary && (
          <div className="p-3.5 rounded-lg bg-[#faf5ec] dark:bg-zinc-950 border border-[#d5cbba] dark:border-zinc-800/80 space-y-1.5 text-xs">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#78716c] dark:text-zinc-500 font-semibold flex flex-wrap items-center justify-between gap-1">
              <span>Policy Overview</span>
              {analysis.model_id && (
                <span className="text-[10px] text-[#78716c] dark:text-zinc-600 font-normal lowercase">
                  model: {analysis.model_id}
                </span>
              )}
            </div>
            <p className="text-[#292524] dark:text-zinc-300 leading-relaxed">{analysis.summary}</p>
          </div>
        )}

        {/* Disclaimer Note */}
        <div className="flex items-start sm:items-center gap-2 text-[11px] text-[#78716c] dark:text-zinc-500 pt-1 font-mono leading-relaxed">
          <Info className="w-3.5 h-3.5 text-[#78716c] dark:text-zinc-500 shrink-0 mt-0.5 sm:mt-0" />
          <span>Informational analysis only. Every finding is tied to verbatim excerpts verified against the raw policy text.</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 gap-1.5 sm:flex sm:items-center sm:gap-2 border-b border-[#d5cbba] dark:border-zinc-800 pb-2.5 text-[11px] sm:text-xs font-mono">
        <button
          onClick={() => setActiveTab('findings')}
          className={`w-full sm:w-auto px-1 sm:px-3 py-2 sm:py-1.5 rounded-lg justify-center whitespace-nowrap min-h-[36px] sm:min-h-0 flex items-center cursor-pointer ${
            activeTab === 'findings'
              ? 'bg-[#1c1917] text-[#faf5ec] dark:bg-zinc-100 dark:text-zinc-950 font-medium border border-[#1c1917] dark:border-zinc-300 btn-3d-sm-primary'
              : 'text-[#5c5549] hover:text-[#1c1917] hover:bg-[#ded6c6]/60 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900 dark:active:bg-zinc-800 transition-colors'
          }`}
        >
          Clauses ({findings.length})
        </button>

        <button
          onClick={() => setActiveTab('diff')}
          className={`w-full sm:w-auto px-1 sm:px-3 py-2 sm:py-1.5 rounded-lg justify-center whitespace-nowrap min-h-[36px] sm:min-h-0 flex items-center cursor-pointer ${
            activeTab === 'diff'
              ? 'bg-[#1c1917] text-[#faf5ec] dark:bg-zinc-100 dark:text-zinc-950 font-medium border border-[#1c1917] dark:border-zinc-300 btn-3d-sm-primary'
              : 'text-[#5c5549] hover:text-[#1c1917] hover:bg-[#ded6c6]/60 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900 dark:active:bg-zinc-800 transition-colors'
          }`}
        >
          Diffs ({diffReports.length})
        </button>

        <button
          onClick={() => setActiveTab('history')}
          className={`w-full sm:w-auto px-1 sm:px-3 py-2 sm:py-1.5 rounded-lg justify-center whitespace-nowrap min-h-[36px] sm:min-h-0 flex items-center cursor-pointer ${
            activeTab === 'history'
              ? 'bg-[#1c1917] text-[#faf5ec] dark:bg-zinc-100 dark:text-zinc-950 font-medium border border-[#1c1917] dark:border-zinc-300 btn-3d-sm-primary'
              : 'text-[#5c5549] hover:text-[#1c1917] hover:bg-[#ded6c6]/60 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900 dark:active:bg-zinc-800 transition-colors'
          }`}
        >
          Log ({history.length})
        </button>

        <button
          onClick={() => setActiveTab('raw')}
          className={`w-full sm:w-auto px-1 sm:px-3 py-2 sm:py-1.5 rounded-lg justify-center whitespace-nowrap min-h-[36px] sm:min-h-0 flex items-center cursor-pointer ${
            activeTab === 'raw'
              ? 'bg-[#1c1917] text-[#faf5ec] dark:bg-zinc-100 dark:text-zinc-950 font-medium border border-[#1c1917] dark:border-zinc-300 btn-3d-sm-primary'
              : 'text-[#5c5549] hover:text-[#1c1917] hover:bg-[#ded6c6]/60 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900 dark:active:bg-zinc-800 transition-colors'
          }`}
        >
          Source Text
        </button>
      </div>

      {/* Tab 1: Findings */}
      {activeTab === 'findings' && (
        <div className="space-y-3">
          {findings.length === 0 ? (
            isFallback ? (
              <div className="p-6 sm:p-8 text-center rounded-xl panel card-3d border-amber-500/30 dark:border-amber-900/40 bg-amber-500/10 dark:bg-amber-950/10 text-xs font-mono space-y-3">
                <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400 mx-auto mb-1" />
                <div className="font-semibold text-[#1c1917] dark:text-zinc-200 text-sm">Clause AI Analysis Deferred (Fallback Mode)</div>
                <div className="text-[#5c5549] dark:text-zinc-400 max-w-lg mx-auto text-xs leading-relaxed">
                  {analysis?.summary || 'Policy successfully extracted and indexed. AI clause evaluation is currently in fallback mode due to free-tier rate limits or unconfigured credentials. Deterministic versioning, hashing, and diff monitoring remain 100% active.'}
                </div>
                <button
                  onClick={handleReanalyze}
                  disabled={analyzing}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-1.5 rounded-lg bg-[#1c1917] hover:bg-[#292524] text-[#faf5ec] dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 border border-[#1c1917] dark:border-zinc-300 font-medium text-xs font-mono inline-flex items-center justify-center gap-1.5 cursor-pointer min-h-[40px] sm:min-h-0 btn-3d-primary"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Re-analyze Clauses Now</span>
                </button>
              </div>
            ) : (
              <div className="p-6 sm:p-8 text-center rounded-xl panel card-3d text-[#5c5549] dark:text-zinc-400 text-xs font-mono space-y-1">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mx-auto mb-1" />
                <div className="font-semibold text-[#1c1917] dark:text-zinc-200 text-sm">No Notable High-Risk Clauses Flagged</div>
                <div className="text-[#78716c] dark:text-zinc-500 max-w-md mx-auto text-[11px] leading-relaxed">
                  No explicit auto-renewal traps, mandatory arbitration waivers, or unexpected data-sharing clauses were identified in the verified text.
                </div>
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {findings.map((f, idx) => (
                <FindingCard key={idx} finding={f} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Diff Change Reports & Detailed Diff Viewer */}
      {activeTab === 'diff' && (
        <div className="space-y-4">
          {diffReports.length === 0 ? (
            <div className="p-8 text-center rounded-xl panel card-3d text-[#78716c] dark:text-zinc-500 text-xs font-mono space-y-1.5">
              <GitCompare className="w-5 h-5 mx-auto opacity-70" />
              <div className="text-[#1c1917] dark:text-zinc-200 font-semibold text-sm">
                No Diff Change Reports Yet
              </div>
              <p className="max-w-md mx-auto leading-relaxed">
                No textual changes have been detected since the initial baseline snapshot. Run &ldquo;Check for Updates&rdquo; to compare against a newer policy version.
              </p>
            </div>
          ) : selectedReport ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 p-3.5 sm:p-4 rounded-xl panel card-3d-sm">
                <div className="flex flex-col gap-3 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedReportId(null);
                      setFullSourceError('');
                    }}
                    className="self-start inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-md bg-[#f5eedf] hover:bg-[#ece5d8] dark:bg-zinc-900 dark:hover:bg-zinc-800 text-[#1c1917] dark:text-zinc-200 btn-3d-sm cursor-pointer min-h-[34px] sm:min-h-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>All Reports ({diffReports.length})</span>
                  </button>
                  <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-0.5">
                    <span className="text-sm sm:text-base font-semibold tracking-tight text-[#1c1917] dark:text-zinc-100">
                      Diff Change Report #{selectedReport.report_number}
                    </span>
                    {selectedReport.old_snapshot_id && selectedReport.new_snapshot_id && (
                      <span className="px-2 py-0.5 rounded bg-[#ece5d8] dark:bg-zinc-900 border border-[#d5cbba] dark:border-zinc-800 text-[11px] text-[#5c5549] dark:text-zinc-400">
                        {snapshotVersionById[selectedReport.old_snapshot_id]
                          ? `v${snapshotVersionById[selectedReport.old_snapshot_id]}`
                          : selectedReport.old_snapshot_id}{' '}
                        &rarr;{' '}
                        {snapshotVersionById[selectedReport.new_snapshot_id]
                          ? `v${snapshotVersionById[selectedReport.new_snapshot_id]}`
                          : selectedReport.new_snapshot_id}
                      </span>
                    )}
                  </div>
                </div>

                {selectedReport.created_at && (
                  <span className="text-[11px] font-mono text-[#78716c] dark:text-zinc-500 flex items-center gap-1">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>{formatLocalDate(selectedReport.created_at)}</span>
                  </span>
                )}
              </div>

              {(() => {
                const oldMissing = Boolean(
                  !reportOldId ||
                    reportOldError ||
                    (reportOldSnap && !reportOldSnap.extracted_text),
                );
                const newMissing = Boolean(
                  !reportNewId ||
                    reportNewError ||
                    (reportNewSnap && !reportNewSnap.extracted_text),
                );
                const noChangesRecorded = (selectedReport.changes || []).length === 0;
                const oldLabel = reportOldId
                  ? snapshotVersionById[reportOldId]
                    ? `v${snapshotVersionById[reportOldId]} (${reportOldId})`
                    : reportOldId
                  : 'previous version';
                const newLabel = reportNewId
                  ? snapshotVersionById[reportNewId]
                    ? `v${snapshotVersionById[reportNewId]} (${reportNewId})`
                    : reportNewId
                  : 'updated version';

                let missingNotice = '';
                if (oldMissing && newMissing) {
                  missingNotice =
                    'Both the previous and updated snapshots for this historical report are not present in storage. Full-source comparison is unavailable, and missing text will not be reconstructed.';
                } else if (oldMissing) {
                  missingNotice = `Previous snapshot (${oldLabel}) is not present in storage${reportOldError ? ` (${reportOldError})` : ''}. Showing only the recorded diff items below; full-source comparison is unavailable.`;
                } else if (newMissing) {
                  missingNotice = `Updated snapshot (${newLabel}) is not present in storage${reportNewError ? ` (${reportNewError})` : ''}. Showing only the recorded diff items below; full-source comparison is unavailable.`;
                }

                const loadingSnaps = Boolean(
                  (reportOldId && !reportOldSnap && !reportOldError) ||
                    (reportNewId && !reportNewSnap && !reportNewError),
                );

                return (
                  <>
                    {(missingNotice || noChangesRecorded) && (
                      <div className="p-3 rounded-lg bg-amber-500/10 dark:bg-amber-950/30 border border-amber-500/30 dark:border-amber-900/60 text-amber-900 dark:text-amber-300 text-xs font-mono flex items-start gap-2.5 leading-relaxed [overflow-wrap:anywhere]">
                        <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          {missingNotice && <p>{missingNotice}</p>}
                          {noChangesRecorded && (
                            <p>
                              No individual clause or line changes were stored for this report. EasyFinePrint will not fabricate missing diff blocks.
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    <DiffViewer
                      key={selectedReport.id}
                      changes={selectedReport.changes || []}
                      analysisSummary={selectedReport.summary || ''}
                      oldFullText={reportOldText}
                      newFullText={reportNewText}
                      oldSnapshotId={oldMissing ? null : reportOldId}
                      newSnapshotId={newMissing ? null : reportNewId}
                      fullSourceLoading={loadingSnaps}
                      fullSourceError={fullSourceError || reportOldError || reportNewError}
                      fullSourceUnavailableReason={missingNotice}
                      onRequestFullSource={() =>
                        ensureSnapshotsCached([reportOldId, reportNewId], setFullSourceError)
                      }
                    />
                  </>
                );
              })()}
            </div>
          ) : (
            <div className="space-y-3">
              {diffReports.map((report) => {
                const rOld = report.old_snapshot_id
                  ? (snapshotCache[report.old_snapshot_id]?.extracted_text ?? null)
                  : null;
                const rNew = report.new_snapshot_id
                  ? (snapshotCache[report.new_snapshot_id]?.extracted_text ?? null)
                  : null;
                const expanded = expandChangesToSeparateHunks(report.changes || [], rOld, rNew);
                const totalDiffs = expanded.length;
                const addCount = expanded.filter((c) => c.change_type === 'addition').length;
                const remCount = expanded.filter((c) => c.change_type === 'removal').length;
                const modCount = expanded.filter((c) => c.change_type === 'modification').length;
                const oldVer = report.old_snapshot_id ? snapshotVersionById[report.old_snapshot_id] : null;
                const newVer = report.new_snapshot_id ? snapshotVersionById[report.new_snapshot_id] : null;

                return (
                  <button
                    key={report.id}
                    type="button"
                    onClick={() => {
                      setFullSourceError('');
                      setSelectedReportId(report.id);
                    }}
                    className="w-full text-left p-3.5 sm:p-5 rounded-xl panel card-3d-interactive cursor-pointer space-y-2.5 sm:space-y-3 group block"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 font-mono">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1c1917] dark:text-zinc-100">
                          <GitCompare className="w-4 h-4 text-[#5c5549] dark:text-zinc-400 shrink-0" />
                          <span>Diff Change Report #{report.report_number}</span>
                        </span>
                        {oldVer && newVer && (
                          <span className="px-2 py-0.5 rounded bg-[#ece5d8] dark:bg-zinc-900 border border-[#d5cbba] dark:border-zinc-800 text-[11px] text-[#5c5549] dark:text-zinc-400">
                            v{oldVer} &rarr; v{newVer}
                          </span>
                        )}
                        {report.created_at && (
                          <span className="text-[11px] text-[#78716c] dark:text-zinc-500 flex items-center gap-1">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{formatLocalDate(report.created_at)}</span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono shrink-0">
                        <span className="px-2 py-0.5 rounded bg-[#ece5d8] border border-[#d5cbba] text-[#5c5549] dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300">
                          {totalDiffs} diff{totalDiffs === 1 ? '' : 's'}
                        </span>
                        {addCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-900/50 dark:text-emerald-400">
                            +{addCount}
                          </span>
                        )}
                        {remCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:bg-rose-950/40 dark:border-rose-900/50 dark:text-rose-400">
                            -{remCount}
                          </span>
                        )}
                        {modCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:bg-amber-950/40 dark:border-amber-900/50 dark:text-amber-400">
                            ~{modCount}
                          </span>
                        )}
                      </div>
                    </div>

                    {report.summary && (
                      <p className="text-xs text-[#5c5549] dark:text-zinc-400 leading-relaxed line-clamp-2">
                        {report.summary}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#d5cbba]/60 dark:border-zinc-800/70 text-xs font-mono">
                      <span className="text-[11px] text-[#78716c] dark:text-zinc-500 truncate min-w-0">
                        {report.old_snapshot_id ? `${report.old_snapshot_id} -> ` : ''}
                        {report.new_snapshot_id || 'Snapshot ID unavailable'}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#1c1917] dark:text-zinc-200 group-hover:translate-x-0.5 transition-transform shrink-0">
                        <span>View Diffs</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: History */}
      {activeTab === 'history' && (
        <VersionHistory
          events={history}
          onViewSnapshot={handleViewSnapshotFromLog}
        />
      )}

      {/* Tab 4: Raw Extracted Text / Historical Snapshots */}
      {activeTab === 'raw' && (
        <div className="panel card-3d rounded-xl p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono text-[#78716c] dark:text-zinc-500 border-b border-[#d5cbba] dark:border-zinc-800 pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#1c1917] dark:text-zinc-200 font-semibold">
                {displayedSnapshotId && snapshotVersionById[displayedSnapshotId]
                  ? `Snapshot v${snapshotVersionById[displayedSnapshotId]}`
                  : 'Snapshot Baseline'}
              </span>
              {displayedSnapshot && (
                <span>
                  ({(displayedSnapshot.extracted_text || '').length.toLocaleString()} characters)
                </span>
              )}
              {displayedSnapshotId === latestSnapshotId && (
                <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-900/50 dark:text-emerald-400">
                  Latest
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
              {snapshotsList.length > 1 && (
                <label className="inline-flex items-center gap-1.5 text-[11px] w-full sm:w-auto min-w-0">
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <select
                    aria-label="Select snapshot version"
                    value={displayedSnapshotId || ''}
                    onChange={(e) => {
                      setSnapshotLoadError('');
                      setSelectedSnapshotId(e.target.value);
                    }}
                    className="w-full sm:w-auto max-w-full min-w-0 px-2 py-1.5 sm:py-1 rounded-md bg-[#faf5ec] dark:bg-zinc-950 border border-[#d5cbba] dark:border-zinc-800 text-[#1c1917] dark:text-zinc-200 text-[11px] font-mono cursor-pointer input-3d"
                  >
                    {snapshotsList.map((s) => (
                      <option key={s.id} value={s.id}>
                        v{s.version}
                        {s.is_latest ? ' (Latest)' : ''} · {formatLocalDate(s.checked_at)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <span className="break-all text-[11px]">ID: {displayedSnapshotId}</span>
            </div>
          </div>

          {displayedSnapshotId && latestSnapshotId && displayedSnapshotId !== latestSnapshotId && (
            <div className="p-2.5 rounded-lg bg-[#faf5ec] dark:bg-zinc-900 border border-[#d5cbba] dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] font-mono text-[#5c5549] dark:text-zinc-400">
              <span>
                Viewing permanently stored historical snapshot
                {snapshotVersionById[displayedSnapshotId] ? ` (v${snapshotVersionById[displayedSnapshotId]})` : ''}.
              </span>
              <button
                type="button"
                onClick={() => {
                  setSnapshotLoadError('');
                  setSelectedSnapshotId(latestSnapshotId);
                }}
                className="w-full sm:w-auto px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 rounded bg-[#f5eedf] hover:bg-[#ece5d8] dark:bg-zinc-800 dark:hover:bg-zinc-700 text-[#1c1917] dark:text-zinc-100 btn-3d-sm cursor-pointer"
              >
                View Latest Snapshot
              </button>
            </div>
          )}

          {snapshotLoadError || (displayedSnapshotId && snapshotErrors[displayedSnapshotId]) ? (
            <div className="p-4 rounded-lg bg-amber-500/10 dark:bg-amber-950/30 border border-amber-500/30 dark:border-amber-900/60 text-amber-900 dark:text-amber-300 text-xs font-mono leading-relaxed [overflow-wrap:anywhere]">
              Historical snapshot ({displayedSnapshotId}) is not present in storage:{' '}
              {snapshotLoadError || snapshotErrors[displayedSnapshotId]}
            </div>
          ) : displayedSnapshotId && !displayedSnapshot ? (
            <div className="p-8 text-center text-xs font-mono text-[#78716c] dark:text-zinc-400 space-y-2">
              <Loader2 className="w-5 h-5 animate-spin mx-auto" />
              <div>Loading stored snapshot text...</div>
            </div>
          ) : (
            <pre className="font-mono text-xs text-[#292524] dark:text-zinc-300 whitespace-pre-wrap leading-relaxed max-h-[450px] sm:max-h-[600px] overflow-y-auto p-3 rounded-lg bg-[#faf5ec] dark:bg-zinc-950 border border-[#d5cbba] dark:border-zinc-800/80 break-words overflow-x-auto">
              {displayedSnapshot?.extracted_text || 'No text content available.'}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
