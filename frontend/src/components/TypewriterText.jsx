import React, { useEffect, useMemo, useRef, useState } from "react";

const HERO_PHRASES = [
  "Public Legal Agreements Auditor",
  "No Sign-Up Needed",
  "Free & Open Source",
  "Historical Revision Tracking",
  "Zero Personal Data Stored",
];

const EMPTY_PHRASES = [""];

const TypewriterView = React.memo(function TypewriterView({
  primaryPhrase,
  className,
  cursorClassName,
  textRef,
  cursorRef,
}) {
  return (
    <span
      data-efp-typewriter=""
      className={className}
      aria-label={primaryPhrase}
    >
      <span ref={textRef} aria-hidden="true">
        {primaryPhrase}
      </span>
      <span
        ref={cursorRef}
        aria-hidden="true"
        className={`efp-type-cursor is-idle ${cursorClassName}`.trim()}
      />
    </span>
  );
});

/**
 * Responsive kinetic typewriter component driven by a timestamp-accurate
 * requestAnimationFrame timeline so theme transitions and React state updates
 * never pause or lag the typing cadence.
 */
function TypewriterText({
  phrases = HERO_PHRASES,
  typeSpeed = 44,
  deleteSpeed = 24,
  holdDuration = 2000,
  initialHoldDuration = 2800,
  pauseBetween = 220,
  className = "",
  cursorClassName = "",
}) {
  const safePhrases = useMemo(
    () => (phrases.length > 0 ? phrases : EMPTY_PHRASES),
    [phrases],
  );
  const primaryPhrase = safePhrases[0];

  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
  );
  const [isDocumentHidden, setIsDocumentHidden] = useState(() =>
    typeof document !== "undefined" ? document.hidden : false,
  );

  const textRef = useRef(null);
  const cursorRef = useRef(null);
  const timelineRef = useRef({
    phraseIndex: 0,
    charCount: primaryPhrase.length,
    phase: "initial-hold",
    accum: 0,
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setReducedMotion(mediaQuery.matches);
    syncMotion();
    mediaQuery.addEventListener("change", syncMotion);
    return () => mediaQuery.removeEventListener("change", syncMotion);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleVisibility = () => setIsDocumentHidden(document.hidden);
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  // Reset timeline whenever the phrase list changes
  useEffect(() => {
    timelineRef.current = {
      phraseIndex: 0,
      charCount: primaryPhrase.length,
      phase: "initial-hold",
      accum: 0,
    };
    if (textRef.current) {
      textRef.current.textContent = primaryPhrase;
    }
    if (cursorRef.current) {
      cursorRef.current.classList.add("is-idle");
    }
  }, [primaryPhrase, safePhrases]);

  useEffect(() => {
    const textEl = textRef.current;
    const cursorEl = cursorRef.current;
    if (!textEl || !cursorEl) return;

    if (reducedMotion || safePhrases.length <= 1) {
      textEl.textContent = primaryPhrase;
      cursorEl.classList.add("is-idle");
      return;
    }

    if (isDocumentHidden) return;

    const delStep = Math.max(1, deleteSpeed);
    const typeStep = Math.max(1, typeSpeed);
    const initHold = Math.max(0, initialHoldDuration);
    const holdMs = Math.max(0, holdDuration);
    const betweenMs = Math.max(0, pauseBetween);

    let rafId = 0;
    let lastTime = performance.now();
    let lastRenderedText = textEl.textContent ?? primaryPhrase;
    let lastIdle = cursorEl.classList.contains("is-idle");

    const tick = (now) => {
      const state = timelineRef.current;
      const dt = Math.min(250, Math.max(0, now - lastTime));
      lastTime = now;
      state.accum += dt;

      let guard = 0;
      while (guard++ < 32) {
        if (state.phase === "initial-hold") {
          if (state.accum >= initHold) {
            state.accum -= initHold;
            state.phase = "deleting";
          } else {
            break;
          }
        } else if (state.phase === "holding") {
          if (state.accum >= holdMs) {
            state.accum -= holdMs;
            state.phase = "deleting";
          } else {
            break;
          }
        } else if (state.phase === "deleting") {
          if (state.charCount > 0) {
            if (state.accum >= delStep) {
              state.accum -= delStep;
              state.charCount -= 1;
            } else {
              break;
            }
          } else {
            state.phase = "pause-between";
          }
        } else if (state.phase === "pause-between") {
          if (state.accum >= betweenMs) {
            state.accum -= betweenMs;
            state.phraseIndex = (state.phraseIndex + 1) % safePhrases.length;
            state.phase = "typing";
          } else {
            break;
          }
        } else if (state.phase === "typing") {
          const phrase = safePhrases[state.phraseIndex % safePhrases.length];
          if (state.charCount < phrase.length) {
            if (state.accum >= typeStep) {
              state.accum -= typeStep;
              state.charCount += 1;
              if (state.charCount >= phrase.length) {
                state.phase = "holding";
              }
            } else {
              break;
            }
          } else {
            state.phase = "holding";
          }
        } else {
          break;
        }
      }

      const activePhrase = safePhrases[state.phraseIndex % safePhrases.length];
      const nextText = activePhrase.slice(0, state.charCount);
      if (nextText !== lastRenderedText) {
        textEl.textContent = nextText;
        lastRenderedText = nextText;
      }

      const nextIdle =
        state.phase === "holding" || state.phase === "initial-hold";
      if (nextIdle !== lastIdle) {
        cursorEl.classList.toggle("is-idle", nextIdle);
        lastIdle = nextIdle;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    deleteSpeed,
    holdDuration,
    initialHoldDuration,
    isDocumentHidden,
    pauseBetween,
    primaryPhrase,
    reducedMotion,
    safePhrases,
    typeSpeed,
  ]);

  if (reducedMotion) {
    return (
      <span data-efp-typewriter="" className={className}>
        {primaryPhrase}
      </span>
    );
  }

  return (
    <TypewriterView
      primaryPhrase={primaryPhrase}
      className={className}
      cursorClassName={cursorClassName}
      textRef={textRef}
      cursorRef={cursorRef}
    />
  );
}

export default React.memo(TypewriterText);
