import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Minus,
  RefreshCw,
  Columns2,
  AlignJustify,
  Check,
  Loader2,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import {
  computeInlineDiff,
  buildFullSourceBlocks,
  expandChangesToSeparateHunks,
} from '../lib/textDiff';
import {
  computeActiveChangeIndex,
  getStickyHeaderBottom,
  isControlsBarScrolledPast,
} from '../lib/diffScroll';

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

function ChangeJumpControl({ activeIdx, total, onJump, compact = false }) {
  if (total === 0) return null;
  const displayIdx = Math.min(activeIdx + 1, total);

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
          onClick={() => onJump(-1)}
          className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 rounded bg-[#faf5ec] hover:bg-[#e8dfd0] active:bg-[#ded6c6] dark:bg-zinc-950 dark:hover:bg-black dark:active:bg-black text-[#1c1917] dark:text-[#faf5ec] dark:border-black btn-3d-sm cursor-pointer flex items-center justify-center"
          aria-label="Previous change"
          title="Previous change"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onJump(1)}
          className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 rounded bg-[#faf5ec] hover:bg-[#e8dfd0] active:bg-[#ded6c6] dark:bg-zinc-950 dark:hover:bg-black dark:active:bg-black text-[#1c1917] dark:text-[#faf5ec] dark:border-black btn-3d-sm cursor-pointer flex items-center justify-center"
          aria-label="Next change"
          title="Next change"
        >
          <ChevronDown className="w-3.5 h-3.5" />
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
  const [hasJumped, setHasJumped] = useState(false);
  const [toolbarInView, setToolbarInView] = useState(true);

  const controlsBarRef = useRef(null);
  const cardsContainerRef = useRef(null);
  const changeCardRefs = useRef([]);
  const activeChangeIdxRef = useRef(0);
  const programmaticScrollRef = useRef(false);
  const programmaticTimersRef = useRef({ idle: null, max: null });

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

  const clearProgrammaticScroll = useCallback(() => {
    const timers = programmaticTimersRef.current;
    if (timers.idle !== null) {
      clearTimeout(timers.idle);
      timers.idle = null;
    }
    if (timers.max !== null) {
      clearTimeout(timers.max);
      timers.max = null;
    }
    programmaticScrollRef.current = false;
  }, []);

  const scheduleProgrammaticIdleEnd = useCallback(() => {
    const timers = programmaticTimersRef.current;
    if (timers.idle !== null) {
      clearTimeout(timers.idle);
    }
    timers.idle = setTimeout(clearProgrammaticScroll, 140);
  }, [clearProgrammaticScroll]);

  const canViewFullSource = Boolean(
    !fullSourceUnavailableReason &&
      ((oldSnapshotId && newSnapshotId) || (oldFullText !== null && newFullText !== null)),
  );

  const handleToggleFullSource = (e) => {
    const checked = e.target.checked;
    clearProgrammaticScroll();
    setViewFullSource(checked);
    setHasJumped(false);
    if (checked) {
      setToolbarInView(true);
    }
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

  const syncFromViewport = useCallback(
    ({ fromUserScroll = false } = {}) => {
      if (typeof window === 'undefined' || typeof document === 'undefined') return;

      const headerBottom = getStickyHeaderBottom(document);
      const controlsEl = controlsBarRef.current;
      if (controlsEl) {
        const controlsRect = controlsEl.getBoundingClientRect();
        setToolbarInView(!isControlsBarScrolledPast(controlsRect, headerBottom));
      }

      if (programmaticScrollRef.current) return;

      const total = filteredChanges.length;
      if (total === 0) return;

      const rects = changeCardRefs.current
        .slice(0, total)
        .map((el) => (el ? el.getBoundingClientRect() : null));

      const viewportHeight = window.innerHeight || document.documentElement?.clientHeight || 0;
      const scrollY =
        window.scrollY ?? window.pageYOffset ?? document.documentElement?.scrollTop ?? 0;
      const docHeight = Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
      );
      const maxScroll = Math.max(0, docHeight - viewportHeight);

      const nextIdx = computeActiveChangeIndex(rects, {
        headerBottom,
        viewportHeight,
        scrollY,
        maxScroll,
      });

      if (nextIdx !== activeChangeIdxRef.current) {
        activeChangeIdxRef.current = nextIdx;
        setActiveChangeIdx(nextIdx);
        if (fromUserScroll) {
          setHasJumped(false);
        }
      }
    },
    [filteredChanges.length],
  );

  useEffect(() => {
    const total = filteredChanges.length;
    changeCardRefs.current.length = total;

    if (viewFullSource || total === 0) {
      clearProgrammaticScroll();
      return undefined;
    }

    let rafId = null;
    let pendingUserScroll = false;

    const scheduleSync = (fromUserScroll = false) => {
      pendingUserScroll = pendingUserScroll || fromUserScroll;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        const userScrolled = pendingUserScroll;
        pendingUserScroll = false;
        syncFromViewport({ fromUserScroll: userScrolled });
      });
    };

    const onScroll = () => {
      if (programmaticScrollRef.current) {
        scheduleProgrammaticIdleEnd();
      }
      scheduleSync(!programmaticScrollRef.current);
    };

    const onResize = () => {
      scheduleSync(false);
    };

    const onScrollEnd = () => {
      if (programmaticScrollRef.current) {
        clearProgrammaticScroll();
      }
    };

    const onUserInterrupt = (e) => {
      if (!programmaticScrollRef.current) return;
      const target = e?.target;
      if (typeof Element !== 'undefined' && target instanceof Element && target.closest('[data-diff-jump-control]')) {
        return;
      }
      clearProgrammaticScroll();
      scheduleSync(true);
    };

    const onKeyDown = (e) => {
      if (!programmaticScrollRef.current) return;
      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'PageUp' ||
        e.key === 'PageDown' ||
        e.key === 'Home' ||
        e.key === 'End' ||
        e.key === ' '
      ) {
        clearProgrammaticScroll();
        scheduleSync(true);
      }
    };

    scheduleSync(false);

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scrollend', onScrollEnd, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.visualViewport?.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('wheel', onUserInterrupt, { passive: true });
    window.addEventListener('touchstart', onUserInterrupt, { passive: true });
    window.addEventListener('pointerdown', onUserInterrupt, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined' && cardsContainerRef.current) {
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(cardsContainerRef.current);
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scrollend', onScrollEnd);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      window.removeEventListener('wheel', onUserInterrupt);
      window.removeEventListener('touchstart', onUserInterrupt);
      window.removeEventListener('pointerdown', onUserInterrupt);
      window.removeEventListener('keydown', onKeyDown);
      resizeObserver?.disconnect();
      clearProgrammaticScroll();
    };
  }, [
    viewFullSource,
    filteredChanges.length,
    effectiveViewMode,
    filter,
    syncFromViewport,
    clearProgrammaticScroll,
    scheduleProgrammaticIdleEnd,
  ]);

  const jumpToChange = (delta) => {
    const total = filteredChanges.length;
    if (total === 0) return;
    const currentIdx = Math.min(activeChangeIdxRef.current, total - 1);
    const nextIdx = (currentIdx + delta + total) % total;
    activeChangeIdxRef.current = nextIdx;
    setActiveChangeIdx(nextIdx);
    setHasJumped(true);

    clearProgrammaticScroll();
    programmaticScrollRef.current = true;
    programmaticTimersRef.current.idle = setTimeout(clearProgrammaticScroll, 220);
    programmaticTimersRef.current.max = setTimeout(clearProgrammaticScroll, 1500);

    const el = changeCardRefs.current[nextIdx];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      clearProgrammaticScroll();
    }
  };

  const showFloatingJumpBar =
    !viewFullSource && !toolbarInView && filteredChanges.length > 0;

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
                  clearProgrammaticScroll();
                  setFilter(type);
                  activeChangeIdxRef.current = 0;
                  setActiveChangeIdx(0);
                  setHasJumped(false);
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
              activeIdx={activeChangeIdx}
              total={filteredChanges.length}
              onJump={jumpToChange}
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
        <div ref={cardsContainerRef} className="space-y-3.5">
          {filteredChanges.map((chg, idx) => {
            const isFocused = hasJumped && idx === activeChangeIdx;
            return (
              <div
                key={chg.change_id}
                ref={(el) => {
                  changeCardRefs.current[idx] = el;
                }}
                className={`panel card-3d-sm rounded-lg overflow-hidden transition-shadow ${
                  isFocused ? 'ring-1 ring-amber-500/70 dark:ring-amber-400/60' : ''
                }`}
              >
                {/* Header Bar */}
                <div className="px-3 sm:px-4 py-2.5 sm:py-2 bg-[#faf5ec] dark:bg-[#e8dfd0] border-b border-[#d5cbba] dark:border-black flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-[#78716c] dark:text-[#5c5549] font-semibold">{chg.change_id}</span>
                    <ChangeTypeBadge changeType={chg.change_type} />
                  </div>

                  {chg.significance && chg.significance !== 'uncertain' && (
                    <span className="text-[11px] text-[#5c5549] dark:text-[#443e35] capitalize bg-[#ece5d8] dark:bg-[#f5eedf] px-2 py-0.5 rounded border border-[#d5cbba] dark:border-black">
                      {chg.significance} significance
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
                  oldText={chg.old_text || ''}
                  newText={chg.new_text || ''}
                  viewMode={effectiveViewMode}
                />

                {/* Explanation section */}
                <ChangeExplanationFooter chg={chg} />
              </div>
            );
          })}
        </div>
      )}

      {/* Floating Change Navigator when scrolled down in default separate-diffs view */}
      {showFloatingJumpBar && (
        <div
          className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] left-4 sm:left-1/2 sm:-translate-x-1/2 z-40 max-w-[calc(100vw-5.5rem)] px-2.5 py-1.5 rounded-full bg-[#faf5ec]/95 dark:bg-zinc-950/95 backdrop-blur-sm border border-[#1c1917] dark:border-black card-3d-sm flex items-center gap-2"
          role="navigation"
          aria-label="Diff change navigation"
        >
          <ChangeJumpControl
            activeIdx={activeChangeIdx}
            total={filteredChanges.length}
            onJump={jumpToChange}
            compact
          />
        </div>
      )}
    </div>
  );
}
