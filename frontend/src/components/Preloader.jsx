import React, { useState, useEffect, useRef } from "react";

const MIN_VISIBLE_MS = 540;
const MAX_WAIT_MS = 760;
const FINAL_HOLD_MS = 90;
const EXIT_DURATION_MS = 300;

const isReducedMotionPreferred = () =>
  typeof window !== "undefined" &&
  Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

export default function Preloader({ onExitStart }) {
  const [percent, setPercent] = useState(() =>
    isReducedMotionPreferred() ? 100 : 0,
  );
  const [exiting, setExiting] = useState(false);
  const [mounted, setMounted] = useState(true);
  const barRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let rafId = null;
    let exitTimer = null;
    let unmountTimer = null;

    const prefersReducedMotion = isReducedMotionPreferred();
    const minDelay = prefersReducedMotion ? 120 : MIN_VISIBLE_MS;
    const maxDelay = prefersReducedMotion ? 200 : MAX_WAIT_MS;
    const exitDuration = prefersReducedMotion ? 150 : EXIT_DURATION_MS;

    const startExit = () => {
      if (cancelled) return;
      setExiting(true);
      onExitStart?.();
      unmountTimer = setTimeout(() => {
        if (!cancelled) {
          setMounted(false);
        }
      }, exitDuration);
    };

    const startTime = performance.now();
    let assetsReady = false;
    let finishStart = 0;
    let finishDuration = 0;
    let finishFrom = 0;
    let currentProgress = prefersReducedMotion ? 100 : 0;
    let completionStarted = false;
    let lastShownPercent = prefersReducedMotion ? 100 : 0;

    const updateVisual = (rawProgress) => {
      currentProgress = Math.min(100, Math.max(currentProgress, rawProgress));
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${(currentProgress / 100).toFixed(4)})`;
      }
      const nextInt = Math.round(currentProgress);
      if (nextInt !== lastShownPercent) {
        lastShownPercent = nextInt;
        setPercent(nextInt);
      }
    };

    if (!prefersReducedMotion) {
      const tick = (now) => {
        if (cancelled) return;

        if (!assetsReady) {
          const baseT = Math.min(1, (now - startTime) / minDelay);
          const eased = 1 - Math.pow(1 - baseT, 3);
          updateVisual(eased * 92);
        } else {
          if (finishStart === 0) {
            finishStart = now;
            finishFrom = currentProgress;
            finishDuration = Math.max(140, startTime + minDelay - now);
          }
          const finishT = Math.min(1, (now - finishStart) / finishDuration);
          const finishEased = 1 - Math.pow(1 - finishT, 3);
          const target = finishFrom + (100 - finishFrom) * finishEased;
          updateVisual(target);

          if (finishT >= 1) {
            if (!completionStarted) {
              completionStarted = true;
              exitTimer = setTimeout(startExit, FINAL_HOLD_MS);
            }
            return;
          }
        }

        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    }

    // Wait for fonts (with strict upper bound so slow networks never stall)
    const fontsReady =
      typeof document !== "undefined" && document.fonts?.ready
        ? document.fonts.ready.catch(() => {})
        : Promise.resolve();

    const maxCap = new Promise((resolve) => setTimeout(resolve, maxDelay));

    Promise.race([fontsReady, maxCap]).then(() => {
      if (cancelled) return;
      assetsReady = true;

      if (prefersReducedMotion) {
        const elapsed = performance.now() - startTime;
        const remaining = Math.max(0, minDelay - elapsed);
        exitTimer = setTimeout(startExit, remaining);
      }
    });

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (exitTimer) clearTimeout(exitTimer);
      if (unmountTimer) clearTimeout(unmountTimer);
    };
  }, [onExitStart]);

  if (!mounted) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading EasyFinePrint"
      className={`efp-preloader ${exiting ? "is-exiting" : ""}`}
    >
      <div className="efp-preloader-content flex flex-col items-center gap-4 px-6 select-none">
        {/* Vector Logo Mark matching /logo.svg */}
        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border border-[#1c1917] dark:border-[var(--edge-card-strong)] shadow-[4px_4px_0_0_var(--shadow-card)] overflow-hidden bg-[#09090b] flex items-center justify-center">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 64 64"
            fill="none"
            className="w-full h-full"
            aria-hidden="true"
          >
            <rect width="64" height="64" rx="14" fill="#09090b" />
            <circle cx="32" cy="14" r="2.5" fill="#ffffff" />
            <line
              x1="32"
              y1="16.5"
              x2="32"
              y2="48"
              stroke="#ffffff"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <line
              x1="22"
              y1="48"
              x2="42"
              y2="48"
              stroke="#ffffff"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <line
              x1="15"
              y1="20"
              x2="49"
              y2="20"
              stroke="#ffffff"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <line
              x1="15"
              y1="20"
              x2="9"
              y2="30"
              stroke="#ffffff"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <line
              x1="15"
              y1="20"
              x2="21"
              y2="30"
              stroke="#ffffff"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path
              d="M7 30 C7 36 23 36 23 30 Z"
              fill="#18181b"
              stroke="#ffffff"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
            <line
              x1="49"
              y1="20"
              x2="43"
              y2="30"
              stroke="#ffffff"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <line
              x1="49"
              y1="20"
              x2="55"
              y2="30"
              stroke="#ffffff"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path
              d="M41 30 C41 36 57 36 57 30 Z"
              fill="#18181b"
              stroke="#ffffff"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
            <circle
              cx="32"
              cy="34"
              r="8"
              fill="#09090b"
              stroke="#ffffff"
              strokeWidth="2"
            />
            <path
              d="M28 34 L30.8 36.8 L36 31.5"
              stroke="#ffffff"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="efp-preloader-check"
            />
          </svg>
        </div>

        {/* Brand Wordmark, Progress Hairline & Percentage Counter */}
        <div className="flex flex-col items-center gap-2">
          <span className="font-sans font-semibold text-base sm:text-lg tracking-tight text-[#1c1917] dark:text-zinc-100">
            EasyFinePrint
          </span>
          <div className="w-28 sm:w-32 h-[2px] rounded-full bg-[#d5cbba] dark:bg-zinc-800 overflow-hidden">
            <div
              ref={barRef}
              className="w-full h-full bg-[#1c1917] dark:bg-zinc-200 efp-preloader-progress"
              style={{ transform: `scaleX(${percent / 100})` }}
            />
          </div>
          <div className="flex items-center justify-center gap-1.5 font-mono text-[11px] tracking-wide text-[#5c5549] dark:text-zinc-400 tabular-nums">
            <span>Loading</span>
            <span className="min-w-[3.5ch] text-right font-medium text-[#1c1917] dark:text-zinc-200">
              {percent}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
