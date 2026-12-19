import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Minus,
  RefreshCw,
  Columns2,
  AlignJustify,
  Check,
  Loader2,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import {
  computeInlineDiff,
  buildFullSourceBlocks,
  expandChangesToSeparateHunks,
} from '../lib/textDiff';
import { getStickyHeaderBottom } from '../lib/diffScroll';

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(max-width: 639px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (e) => setIsMobile(e.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return isMobile;
}

function ChangeTypeBadge({ changeType }) {
  if (changeType === 'addition') {
    return (
      <span className="text-emerald-800 bg-emerald-500/10 dark:text-emerald-950 dark:bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-500/30 dark:border-emerald-600 flex items-center gap-1">
        <Plus className="w-3 h-3 shrink-0" /> Added clause
      </span>
    );
  }
  if (changeType === 'removal') {
    return (
      <span className="text-rose-800 bg-rose-500/10 dark:text-rose-950 dark:bg-rose-100 px-1.5 py-0.5 rounded border border-rose-500/30 dark:border-rose-600 flex items-center gap-1">
        <Minus className="w-3 h-3 shrink-0" /> Removed clause
      </span>
    );
  }
  return (
    <span className="text-amber-800 bg-amber-500/10 dark:text-amber-950 dark:bg-amber-100 px-1.5 py-0.5 rounded border border-amber-500/30 dark:border-amber-600 flex items-center gap-1">
      <RefreshCw className="w-3 h-3 shrink-0" /> Modified wording
    </span>
  );
}

function InlineSegments({ segments, mode = 'side-by-side' }) {
  if (!segments || segments.length === 0) return null;
  return segments.map((seg, idx) => {
    if (seg.type === 'removed') {
      return (
        <del
          key={idx}
          className={`bg-rose-500/20 text-rose-900 dark:bg-rose-500/25 dark:text-rose-950 rounded-[2px] px-0.5 ${
            mode === 'unified' ? 'line-through decoration-rose-500/60' : 'no-underline'
          }`}
        >
          {seg.text}
        </del>
      );
    }
    if (seg.type === 'added') {
      return (
        <ins
          key={idx}
          className="bg-emerald-500/20 text-emerald-900 dark:bg-emerald-500/25 dark:text-emerald-950 rounded-[2px] px-0.5 no-underline"
        >
          {seg.text}
        </ins>
      );
    }
    return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
  });
}

function ChangeDiffContent({ oldText, newText, viewMode, compact = false }) {
  const { oldSegments, newSegments, unifiedSegments } = useMemo(
    () => computeInlineDiff(oldText, newText),
    [oldText, newText],
  );

  const cellPadding = compact ? 'px-3 py-2' : 'p-2.5 sm:p-3';

  if (viewMode === 'unified') {
    return (
      <div
        className={`${cellPadding} bg-[#faf5ec] dark:bg-[#f5eedf] text-[#292524] dark:text-[#292524] text-xs font-mono whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]`}
      >
        <InlineSegments segments={unifiedSegments} mode="unified" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 divide-x divide-[#d5cbba] dark:divide-black bg-[#faf5ec] dark:bg-[#f5eedf] text-xs font-mono">
      <div className={`${cellPadding} text-[#292524] dark:text-[#292524] whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere] min-w-0`}>
        {oldSegments.length > 0 ? (
          <InlineSegments segments={oldSegments} mode="side-by-side" />
        ) : (
          <span className="text-[#78716c] dark:text-[#5c5549] italic select-none">
            -
          </span>
        )}
      </div>

      <div className={`${cellPadding} text-[#292524] dark:text-[#292524] whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere] min-w-0`}>
        {newSegments.length > 0 ? (
          <InlineSegments segments={newSegments} mode="side-by-side" />
        ) : (
          <span className="text-[#78716c] dark:text-[#5c5549] italic select-none">
            -
          </span>
        )}
      </div>
    </div>
  );
}

function ChangeExplanationFooter({ chg }) {
  if (!chg || (!chg.explanation && !chg.possible_implication && !chg.uncertainty)) return null;

  return (
    <div className="px-3 sm:px-4 py-3 border-t border-[#d5cbba] dark:border-[#d5cbba] bg-[#faf5ec]/60 dark:bg-[#ece3d3] space-y-1.5 text-xs">
      {chg.explanation && (
        <div>
          <span className="font-semibold text-[#1c1917] dark:text-[#1c1917]">Wording change: </span>
          <span className="text-[#5c5549] dark:text-[#443e35] leading-relaxed">{chg.explanation}</span>
        </div>
      )}
      {chg.possible_implication && (
        <div>
          <span className="font-semibold text-[#1c1917] dark:text-[#1c1917]">Practical impact: </span>
          <span className="text-[#5c5549] dark:text-[#443e35] leading-relaxed">{chg.possible_implication}</span>
        </div>
      )}
      {chg.uncertainty && (
        <div className="text-[11px] font-mono text-[#78716c] dark:text-[#5c5549] [overflow-wrap:anywhere]">
          Note: {chg.uncertainty}
        </div>
      )}
    </div>
  );
}

function ChangeJumpControl({ activeIdx, total, onStep, compact = false }) {
  if (total === 0) return null;
  const safeIdx = Math.min(Math.max(activeIdx, 0), total - 1);
  const displayIdx = safeIdx + 1;
  const isFirst = safeIdx <= 0;
  const isLast = safeIdx >= total - 1;

  return (
    <div
      data-diff-jump-control
      className="flex items-center gap-1.5 text-[11px] font-mono text-[#1c1917] dark:text-zinc-200"
    >
      <span className="whitespace-nowrap px-1">
        {compact ? `${displayIdx} / ${total}` : `Change ${displayIdx} of ${total}`}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onStep(-1)}
          disabled={isFirst}
          className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 rounded bg-[#faf5ec] hover:bg-[#e8dfd0] active:bg-[#ded6c6] dark:bg-zinc-950 dark:hover:bg-black dark:active:bg-black text-[#1c1917] dark:text-[#faf5ec] dark:border-black btn-3d-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center"
          aria-label="Previous change"
          title="Previous change"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onStep(1)}
          disabled={isLast}
          className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 rounded bg-[#faf5ec] hover:bg-[#e8dfd0] active:bg-[#ded6c6] dark:bg-zinc-950 dark:hover:bg-black dark:active:bg-black text-[#1c1917] dark:text-[#faf5ec] dark:border-black btn-3d-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center"
          aria-label="Next change"
          title="Next change"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export default function DiffViewer({
  changes = [],
  diffSummary = null,
  analysisSummary = '',
  oldFullText = null,
  newFullText = null,
  oldSnapshotId = null,
  newSnapshotId = null,
  fullSourceLoading = false,
  fullSourceError = '',
  fullSourceUnavailableReason = '',
  onRequestFullSource = null,
}) {
  const isMobile = useIsMobile();
  const [filter, setFilter] = useState('all');
  const [viewMode, setViewMode] = useState('side-by-side');
  const [viewFullSource, setViewFullSource] = useState(false);
  const [activeChangeIdx, setActiveChangeIdx] = useState(0);
  const [navScrollRequest, setNavScrollRequest] = useState({ seq: 0, target: 'bottom' });

  const controlsBarRef = useRef(null);
  const cardsContainerRef = useRef(null);
  const paginationNavRef = useRef(null);

  // Mobile always uses unified diff; desktop/tablet allows Side by side (default) or Unified
  const effectiveViewMode = isMobile ? 'unified' : viewMode;

  // Expand any coarse legacy diff block into all individual separate diffs
  const separateChanges = useMemo(
    () => expandChangesToSeparateHunks(changes, oldFullText, newFullText),
    [changes, oldFullText, newFullText],
  );

  const additionsCount =
    separateChanges.length > 0
      ? separateChanges.filter((c) => c.change_type === 'addition').length
      : (diffSummary?.additions ?? 0);
  const removalsCount =
    separateChanges.length > 0
      ? separateChanges.filter((c) => c.change_type === 'removal').length
      : (diffSummary?.removals ?? 0);
  const modificationsCount =
    separateChanges.length > 0
      ? separateChanges.filter((c) => c.change_type === 'modification').length
      : (diffSummary?.modifications ?? 0);

  const filteredChanges = useMemo(
    () =>
      separateChanges.filter((c) => {
        if (filter === 'all') return true;
        return c.change_type === filter;
      }),
    [separateChanges, filter],
  );

  const canViewFullSource = Boolean(
    !fullSourceUnavailableReason &&
      ((oldSnapshotId && newSnapshotId) || (oldFullText !== null && newFullText !== null)),
  );

  const handleToggleFullSource = (e) => {
    const checked = e.target.checked;
    setViewFullSource(checked);
    if (checked && (oldFullText === null || newFullText === null) && onRequestFullSource) {
      onRequestFullSource();
    }
  };

  const fullBlocks = useMemo(() => {
    if (!viewFullSource || oldFullText === null || newFullText === null) {
      return [];
    }
    return buildFullSourceBlocks(oldFullText, newFullText, changes);
  }, [viewFullSource, oldFullText, newFullText, changes]);

  const safeActiveIdx =
    filteredChanges.length > 0
      ? Math.min(Math.max(activeChangeIdx, 0), filteredChanges.length - 1)
      : 0;

  const goToChange = (nextIdx, scrollTarget = 'bottom') => {
    const total = filteredChanges.length;
    if (total === 0) return;
    const clamped = Math.min(Math.max(nextIdx, 0), total - 1);
    if (clamped === safeActiveIdx) return;
    setActiveChangeIdx(clamped);
    setNavScrollRequest((prev) => ({ seq: prev.seq + 1, target: scrollTarget }));
  };

  useEffect(() => {
    if (navScrollRequest.seq === 0 || viewFullSource) return undefined;
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;

    const rafId = window.requestAnimationFrame(() => {
      const viewportHeight =
        window.visualViewport?.height || window.innerHeight || document.documentElement?.clientHeight || 0;
      const scrollY = window.scrollY ?? window.pageYOffset ?? document.documentElement?.scrollTop ?? 0;
      const docHeight = Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
      );
      const maxScroll = Math.max(0, docHeight - viewportHeight);

      if (navScrollRequest.target === 'top') {
        const controlsEl = controlsBarRef.current;
        if (!controlsEl) return;
        const headerBottom = getStickyHeaderBottom(document);
        const rect = controlsEl.getBoundingClientRect();
        // Keep the top "Change X of Y" bar visible: scroll only if obscured or out of view.
        if (rect.top < headerBottom || rect.bottom > viewportHeight) {
          const targetY = Math.min(
            maxScroll,
            Math.max(0, scrollY + rect.top - headerBottom - 12),
          );
          if (Math.abs(targetY - scrollY) >= 2) {
            window.scrollTo({ top: targetY, behavior: 'smooth' });
          }
        }
        return;
      }

      const navEl = paginationNavRef.current;
      if (!navEl) return;
      const rect = navEl.getBoundingClientRect();
      const bottomPadding = 24;
      const targetY = Math.min(
        maxScroll,
        Math.max(0, scrollY + rect.bottom - viewportHeight + bottomPadding),
      );
      if (Math.abs(targetY - scrollY) >= 2) {
        window.scrollTo({ top: targetY, behavior: 'smooth' });
      }
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [navScrollRequest, viewFullSource]);

  const stepChange = (delta, scrollTarget = 'bottom') => {
    goToChange(safeActiveIdx + delta, scrollTarget);
  };

  const activeChange = filteredChanges[safeActiveIdx] || null;

  return (
    <div className="space-y-4">
      {/* Diff Controls & Counters */}
      <div
        ref={controlsBarRef}
        className="flex flex-col gap-3 pb-3 border-b border-[#d5cbba] dark:border-zinc-700"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
            <span className="text-[#1c1917] dark:text-zinc-200 text-[11px] mr-1">Diff stats:</span>
            <span className="px-2 py-0.5 rounded bg-[#faf5ec] border border-[#1c1917] text-[#1c1917] dark:bg-[#e8dfd0] dark:border-black dark:text-[#1c1917]">
              {separateChanges.length} total
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:bg-emerald-100 dark:border-emerald-600 dark:text-emerald-950">
              +{additionsCount}
            </span>
            <span className="px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:bg-rose-100 dark:border-rose-600 dark:text-rose-950">
              -{removalsCount}
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:bg-amber-100 dark:border-amber-600 dark:text-amber-950">
              ~{modificationsCount}
            </span>
          </div>

          {/* Filter buttons */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {['all', 'addition', 'removal', 'modification'].map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setFilter(type);
                  setActiveChangeIdx(0);
                }}
                className={`px-3 sm:px-2.5 py-1.5 sm:py-1 rounded text-xs font-mono capitalize whitespace-nowrap cursor-pointer min-h-[36px] sm:min-h-0 flex items-center justify-center ${
                  filter === type
                    ? 'bg-[#1c1917] text-[#faf5ec] dark:bg-zinc-950 dark:text-[#faf5ec] font-medium border border-[#1c1917] dark:border-black btn-3d-sm-primary'
                    : 'bg-[#faf5ec] text-[#1c1917] hover:bg-[#e8dfd0] hover:text-black dark:bg-[#e8dfd0] dark:text-[#1c1917] dark:hover:bg-[#f5eedf] btn-3d-sm'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        {/* Desktop: Layout Toggle + View Full Source + Change Nav | Mobile: View Full Source + Change Nav */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            {/* Side by side / Unified segmented toggle (desktop/tablet only; mobile is always unified) */}
            {!isMobile && (
              <div
                role="group"
                aria-label="Diff layout"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#1c1917] dark:bg-[#dad0be] segmented-3d text-xs font-mono"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('side-by-side')}
                  aria-pressed={viewMode === 'side-by-side'}
                  className={`px-2.5 py-1 rounded-md transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    viewMode === 'side-by-side'
                      ? 'bg-[#faf5ec] dark:bg-zinc-950 text-[#1c1917] dark:text-[#faf5ec] dark:border-black font-medium btn-3d-sm'
                      : 'text-[#e5ddcf] dark:text-[#292524] hover:text-[#faf5ec] dark:hover:text-black hover:bg-[#292524] dark:hover:bg-[#e8dfd0]/60'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Side by side</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('unified')}
                  aria-pressed={viewMode === 'unified'}
                  className={`px-2.5 py-1 rounded-md transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    viewMode === 'unified'
                      ? 'bg-[#faf5ec] dark:bg-zinc-950 text-[#1c1917] dark:text-[#faf5ec] dark:border-black font-medium btn-3d-sm'
                      : 'text-[#e5ddcf] dark:text-[#292524] hover:text-[#faf5ec] dark:hover:text-black hover:bg-[#292524] dark:hover:bg-[#e8dfd0]/60'
                  }`}
                >
                  <AlignJustify className="w-3.5 h-3.5 shrink-0" />
                  <span>Unified</span>
                </button>
              </div>
            )}

            {/* View full source checkmark */}
            <label
              title={
                fullSourceUnavailableReason
                  ? fullSourceUnavailableReason
                  : canViewFullSource
                  ? 'Show full source text at one go with changed portions highlighted'
                  : 'Requires both previous and updated snapshots to view full source'
              }
              className={`inline-flex items-center gap-2 text-xs font-mono select-none min-h-[36px] sm:min-h-0 py-1.5 sm:py-1 px-2.5 sm:px-2 rounded-md border transition-colors whitespace-nowrap ${
                canViewFullSource
                  ? 'cursor-pointer border-[#1c1917] bg-[#faf5ec] hover:bg-[#e8dfd0] text-[#1c1917] dark:border-black dark:bg-[#e8dfd0] dark:hover:bg-[#f5eedf] dark:text-[#1c1917]'
                  : 'cursor-not-allowed opacity-50 border-[#1c1917]/40 bg-[#f5eedf]/60 text-[#78716c] dark:border-black dark:bg-[#e8dfd0]/60 dark:text-[#5c5549]'
              }`}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={viewFullSource}
                disabled={!canViewFullSource}
                onChange={handleToggleFullSource}
              />
              <span
                className={`w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors shrink-0 ${
                  viewFullSource
                    ? 'bg-[#1c1917] border-[#1c1917] text-[#faf5ec] dark:bg-zinc-950 dark:border-black dark:text-[#faf5ec]'
                    : 'bg-[#faf5ec] border-[#bfb4a0] dark:bg-[#f5eedf] dark:border-black'
                }`}
              >
                {viewFullSource && <Check className="w-3 h-3 stroke-[2.75]" />}
              </span>
              <span>View full source</span>
            </label>
          </div>

          {/* Change navigation controls shown by default (not in View full source) */}
          {!viewFullSource && filteredChanges.length > 0 && (
            <ChangeJumpControl
              activeIdx={safeActiveIdx}
              total={filteredChanges.length}
              onStep={(delta) => stepChange(delta, 'top')}
              compact={isMobile}
            />
          )}
        </div>
      </div>

      {/* Change Summary Card */}
      {analysisSummary && (
        <div className="p-3.5 rounded-lg bg-[#faf5ec] dark:bg-[#e8dfd0] card-3d-sm text-xs text-[#292524] dark:text-[#292524] space-y-1">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#78716c] dark:text-[#5c5549] font-semibold">
            Summary of What Changed
          </div>
          <p className="leading-relaxed">{analysisSummary}</p>
        </div>
      )}

      {/* Main Diff Content */}
      {viewFullSource ? (
        fullSourceLoading ? (
          <div className="p-8 text-center rounded-xl panel card-3d text-[#78716c] dark:text-[#443e35] text-xs font-mono space-y-2">
            <Loader2 className="w-5 h-5 animate-spin mx-auto" />
            <div>Loading full policy versions...</div>
          </div>
        ) : fullSourceError ? (
          <div className="p-6 text-center rounded-xl panel card-3d text-rose-800 dark:text-rose-900 text-xs font-mono">
            {fullSourceError}
          </div>
        ) : oldFullText === null || newFullText === null ? (
          <div className="p-6 text-center rounded-xl panel card-3d text-[#78716c] dark:text-[#5c5549] text-xs font-mono">
            Full snapshot text is not available for this comparison.
          </div>
        ) : (
          <div className="panel card-3d-sm rounded-lg overflow-hidden">
            {/* Full Source Header */}
            {effectiveViewMode === 'side-by-side' ? (
              <div className="grid grid-cols-2 divide-x divide-[#d5cbba] dark:divide-black bg-[#f5eedf] dark:bg-[#e8dfd0] border-b border-[#d5cbba] dark:border-black text-[11px] font-mono text-[#5c5549] dark:text-[#443e35]">
                <div className="px-3 py-2 flex items-center justify-between gap-2 min-w-0">
                  <span className="font-semibold text-[#1c1917] dark:text-[#1c1917]">Previous Version</span>
                  <span className="text-[10px] text-[#78716c] dark:text-[#5c5549] truncate">
                    {oldSnapshotId ? `${oldSnapshotId} · ` : ''}
                    {oldFullText.length.toLocaleString()} chars
                  </span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-2 min-w-0">
                  <span className="font-semibold text-[#1c1917] dark:text-[#1c1917]">Updated Version</span>
                  <span className="text-[10px] text-[#78716c] dark:text-[#5c5549] truncate">
                    {newSnapshotId ? `${newSnapshotId} · ` : ''}
                    {newFullText.length.toLocaleString()} chars
                  </span>
                </div>
              </div>
            ) : (
              <div className="px-3 sm:px-4 py-2 bg-[#f5eedf] dark:bg-[#e8dfd0] border-b border-[#d5cbba] dark:border-black flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#5c5549] dark:text-[#443e35]">
                <span className="font-semibold text-[#1c1917] dark:text-[#1c1917]">
                  Full Source Comparison (Unified)
                </span>
                <span className="text-[10px] text-[#78716c] dark:text-[#5c5549]">
                  {oldFullText.length.toLocaleString()} &rarr; {newFullText.length.toLocaleString()} chars
                </span>
              </div>
            )}

            {/* Single Continuous Full Source Diff Body */}
            <div className="divide-y divide-[#d5cbba]/40 dark:divide-[#d5cbba] bg-[#faf5ec] dark:bg-[#f5eedf]">
              {fullBlocks.map((block, idx) => {
                if (block.type === 'equal') {
                  const joined = block.paragraphs.join('\n');
                  if (effectiveViewMode === 'unified') {
                    return (
                      <div
                        key={`eq_${idx}`}
                        className="px-3 py-2 text-xs font-mono text-[#292524] dark:text-[#292524] whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]"
                      >
                        {joined}
                      </div>
                    );
                  }
                  return (
                    <div
                      key={`eq_${idx}`}
                      className="grid grid-cols-2 divide-x divide-[#d5cbba]/70 dark:divide-black text-xs font-mono text-[#292524] dark:text-[#292524]"
                    >
                      <div className="px-3 py-2 whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere] min-w-0">
                        {joined}
                      </div>
                      <div className="px-3 py-2 whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere] min-w-0">
                        {joined}
                      </div>
                    </div>
                  );
                }

                const matchesFilter = filter === 'all' || block.changeType === filter;
                if (!matchesFilter) {
                  const fallbackText = block.newText || block.oldText || '';
                  if (effectiveViewMode === 'unified') {
                    return (
                      <div
                        key={`muted_${idx}`}
                        className="px-3 py-2 text-xs font-mono text-[#5c5549] dark:text-[#443e35] whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]"
                      >
                        {fallbackText}
                      </div>
                    );
                  }
                  return (
                    <div
                      key={`muted_${idx}`}
                      className="grid grid-cols-2 divide-x divide-[#d5cbba]/70 dark:divide-black text-xs font-mono text-[#5c5549] dark:text-[#443e35]"
                    >
                      <div className="px-3 py-2 whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere] min-w-0">
                        {block.oldText || <span className="text-[#78716c] dark:text-[#5c5549] italic">-</span>}
                      </div>
                      <div className="px-3 py-2 whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere] min-w-0">
                        {block.newText || <span className="text-[#78716c] dark:text-[#5c5549] italic">-</span>}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={`chg_${idx}`}
                    className="border-l-2 border-l-amber-500/40 dark:border-l-amber-600"
                  >
                    <ChangeDiffContent
                      oldText={block.oldText}
                      newText={block.newText}
                      viewMode={effectiveViewMode}
                      compact
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : separateChanges.length === 0 ? (
        <div className="p-8 text-center rounded-xl panel card-3d text-[#78716c] dark:text-[#5c5549] text-xs font-mono">
          No individual changes were stored for this report.
        </div>
      ) : filteredChanges.length === 0 ? (
        <div className="p-8 text-center rounded-xl panel card-3d text-[#78716c] dark:text-[#5c5549] text-xs font-mono">
          No changes match the selected filter.
        </div>
      ) : (
        <div ref={cardsContainerRef} className="space-y-3.5 [overflow-anchor:none]">
          {activeChange && (
            <div
              key={`${activeChange.change_id}-${safeActiveIdx}`}
              className="panel card-3d-sm rounded-lg overflow-hidden"
            >
              {/* Header Bar */}
              <div className="px-3 sm:px-4 py-2.5 sm:py-2 bg-[#faf5ec] dark:bg-[#e8dfd0] border-b border-[#d5cbba] dark:border-black flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-[#78716c] dark:text-[#5c5549] font-semibold">
                    {activeChange.change_id}
                  </span>
                  <ChangeTypeBadge changeType={activeChange.change_type} />
                </div>

                {activeChange.significance && activeChange.significance !== 'uncertain' && (
                  <span className="text-[11px] text-[#5c5549] dark:text-[#443e35] capitalize bg-[#ece5d8] dark:bg-[#f5eedf] px-2 py-0.5 rounded border border-[#d5cbba] dark:border-black">
                    {activeChange.significance} significance
                  </span>
                )}
              </div>

              {/* Column Sub-headers for Side by side (desktop/tablet only) */}
              {effectiveViewMode === 'side-by-side' && (
                <div className="grid grid-cols-2 divide-x divide-[#d5cbba] dark:divide-black bg-[#f5eedf]/70 dark:bg-[#ece3d3] border-b border-[#d5cbba] dark:border-black text-[10px] font-mono uppercase tracking-wider text-[#78716c] dark:text-[#5c5549]">
                  <div className="px-3 py-1">Previous</div>
                  <div className="px-3 py-1">Updated</div>
                </div>
              )}

              {/* Neutral diff container with inline red/green highlights */}
              <ChangeDiffContent
                oldText={activeChange.old_text || ''}
                newText={activeChange.new_text || ''}
                viewMode={effectiveViewMode}
              />

              {/* Explanation section */}
              <ChangeExplanationFooter chg={activeChange} />
            </div>
          )}

          {/* In-place chronological pagination bar */}
          {filteredChanges.length > 1 && (
            <nav
              ref={paginationNavRef}
              aria-label="Diff change pagination"
              className="p-3 sm:px-4 sm:py-3 rounded-lg bg-[#faf5ec] dark:bg-[#e8dfd0] card-3d-sm grid grid-cols-2 sm:flex sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4"
            >
              <div className="col-span-2 sm:order-2 flex flex-col gap-1.5 sm:flex-1 sm:max-w-[240px] sm:mx-auto">
                <div className="flex items-center justify-between sm:justify-center gap-2 text-[11px] font-mono text-[#5c5549] dark:text-[#443e35]">
                  <span>
                    Diff {safeActiveIdx + 1} of {filteredChanges.length}
                  </span>
                  {safeActiveIdx >= filteredChanges.length - 1 && (
                    <span className="text-[10px] uppercase tracking-wider text-[#78716c] dark:text-[#5c5549] sm:hidden">
                      End of report
                    </span>
                  )}
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#e5ddcf] dark:bg-[#dad0be] border border-[#d5cbba] dark:border-black overflow-hidden">
                  <div
                    className="h-full bg-[#1c1917] dark:bg-zinc-950 transition-all duration-200"
                    style={{
                      width: `${((safeActiveIdx + 1) / filteredChanges.length) * 100}%`,
                    }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => stepChange(-1)}
                disabled={safeActiveIdx <= 0}
                className="sm:order-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-1.5 rounded-lg bg-[#faf5ec] hover:bg-[#e8dfd0] active:bg-[#ded6c6] dark:bg-[#f5eedf] dark:hover:bg-[#faf5ec] dark:active:bg-[#e8dfd0] text-[#1c1917] dark:text-[#1c1917] text-xs font-mono font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-h-[42px] sm:min-h-[36px] btn-3d-sm shrink-0"
              >
                <ChevronLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span>Previous</span>
              </button>

              {safeActiveIdx < filteredChanges.length - 1 ? (
                <button
                  type="button"
                  onClick={() => stepChange(1)}
                  aria-label={`View more: next diff (${safeActiveIdx + 2} of ${filteredChanges.length})`}
                  className="sm:order-3 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-1.5 rounded-lg bg-[#1c1917] hover:bg-[#292524] active:bg-black text-[#faf5ec] dark:bg-zinc-950 dark:hover:bg-zinc-900 dark:active:bg-black dark:text-[#faf5ec] border border-[#1c1917] dark:border-zinc-950 text-xs font-mono font-medium cursor-pointer min-h-[42px] sm:min-h-[36px] btn-3d-primary shrink-0"
                >
                  <span>View more</span>
                  <ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => goToChange(0)}
                  className="sm:order-3 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-1.5 rounded-lg bg-[#1c1917] hover:bg-[#292524] active:bg-black text-[#faf5ec] dark:bg-zinc-950 dark:hover:bg-zinc-900 dark:active:bg-black dark:text-[#faf5ec] border border-[#1c1917] dark:border-zinc-950 text-xs font-mono font-medium cursor-pointer min-h-[42px] sm:min-h-[36px] btn-3d-primary shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Back to first</span>
                </button>
              )}
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
