import React, { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLocation } from "react-router-dom";
import DotGrid from "./DotGrid";

const COMPONENT_SELECTOR = [
  "header",
  "footer",
  "nav",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "button",
  "a",
  "input",
  "textarea",
  "select",
  "option",
  "label",
  "form",
  "fieldset",
  "summary",
  "details",
  "article",
  "aside",
  "pre",
  "code",
  "svg",
  "img",
  "video",
  "canvas",
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="tablist"]',
  '[role="menuitem"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="option"]',
  '[role="dialog"]',
  '[role="alert"]',
  '[aria-modal="true"]',
  ".panel",
  ".card-3d",
  ".card-3d-sm",
  ".card-3d-interactive",
  ".table-3d",
  ".segmented-3d",
  ".badge-3d",
  ".input-3d",
  ".btn-3d-primary",
  ".btn-3d-secondary",
  ".btn-3d-sm",
  ".btn-3d-sm-primary",
  ".efp-preloader",
  "[data-no-bg-shock]",
].join(", ");

function hasFullBoxBorder(style) {
  const sides = [
    [style.borderTopWidth, style.borderTopStyle, style.borderTopColor],
    [style.borderRightWidth, style.borderRightStyle, style.borderRightColor],
    [style.borderBottomWidth, style.borderBottomStyle, style.borderBottomColor],
    [style.borderLeftWidth, style.borderLeftStyle, style.borderLeftColor],
  ];
  return sides.every(
    ([width, borderStyle, color]) =>
      parseFloat(width) > 0 &&
      borderStyle !== "none" &&
      !isTransparentColor(color),
  );
}

const OPAQUE_COMPONENT_SELECTOR = [
  "footer",
  "button",
  "input",
  "textarea",
  "select",
  "option",
  "form",
  "fieldset",
  "table",
  "details",
  "summary",
  "pre",
  "code",
  '[role="button"]',
  '[role="tab"]',
  '[role="tablist"]',
  '[role="menu"]',
  '[role="menuitem"]',
  '[role="dialog"]',
  '[role="alert"]',
  '[aria-modal="true"]',
  ".panel",
  ".card-3d",
  ".card-3d-sm",
  ".card-3d-interactive",
  ".table-3d",
  ".segmented-3d",
  ".badge-3d",
  ".input-3d",
  ".btn-3d-primary",
  ".btn-3d-secondary",
  ".btn-3d-sm",
  ".btn-3d-sm-primary",
  ".efp-preloader",
].join(", ");

const TEXT_CONTENT_SELECTOR = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "span",
  "strong",
  "em",
  "b",
  "i",
  "u",
  "s",
  "small",
  "sub",
  "sup",
  "mark",
  "time",
  "li",
  "ol",
  "ul",
  "dl",
  "dt",
  "dd",
  "blockquote",
  "q",
  "cite",
  "abbr",
  "address",
  "kbd",
].join(", ");

function isTransparentColor(color) {
  if (!color || color === "transparent") return true;
  const rgbaMatch = color.match(
    /rgba?\([^,]+,[^,]+,[^,]+(?:,\s*([\d.]+%?))?\)/i,
  );
  if (rgbaMatch) {
    if (rgbaMatch[1] === undefined) return false;
    const alpha = rgbaMatch[1].endsWith("%")
      ? parseFloat(rgbaMatch[1]) / 100
      : parseFloat(rgbaMatch[1]);
    return alpha === 0;
  }
  const slashMatch = color.match(/\/\s*([\d.]+%?)\s*\)$/);
  if (slashMatch) {
    const alpha = slashMatch[1].endsWith("%")
      ? parseFloat(slashMatch[1]) / 100
      : parseFloat(slashMatch[1]);
    return alpha === 0;
  }
  return false;
}

function hasOpenModalOrOverlay() {
  if (typeof document === "undefined") return false;
  if (document.body.style.overflow === "hidden") return true;
  return Boolean(
    document.querySelector('[role="dialog"], [aria-modal="true"]'),
  );
}

function isInsideUiComponent(target) {
  const startEl =
    target instanceof Element ? target : target?.parentElement ?? null;
  if (!startEl) return false;

  if (startEl.closest(COMPONENT_SELECTOR)) {
    return true;
  }

  let el = startEl;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = window.getComputedStyle(el);
    if (
      !isTransparentColor(style.backgroundColor) ||
      style.backgroundImage !== "none" ||
      style.boxShadow !== "none" ||
      hasFullBoxBorder(style)
    ) {
      return true;
    }
    el = el.parentElement;
  }

  return false;
}

function hasDirectTextContent(el) {
  if (!el || !el.childNodes) return false;
  for (let i = 0; i < el.childNodes.length; i++) {
    const node = el.childNodes[i];
    if (node.nodeType === 3 && node.textContent && node.textContent.trim().length > 0) {
      return true;
    }
  }
  return false;
}

function isNonBackgroundShockTarget(target) {
  if (!target) return true;
  if (target.nodeType === 3) return true;
  if (isInsideUiComponent(target)) return true;

  const startEl =
    target instanceof Element ? target : target?.parentElement ?? null;
  if (!startEl) return false;

  if (startEl.closest(TEXT_CONTENT_SELECTOR)) {
    return true;
  }

  return hasDirectTextContent(startEl);
}

function isInsideOpaqueComponent(el, stopAt, cache) {
  if (!el || el === stopAt) return false;
  if (cache?.has(el)) return cache.get(el);

  if (el.closest(OPAQUE_COMPONENT_SELECTOR)) {
    cache?.set(el, true);
    return true;
  }

  const visited = [];
  let curr = el;
  let result = false;
  while (
    curr &&
    curr !== stopAt &&
    curr !== document.body &&
    curr !== document.documentElement
  ) {
    if (cache?.has(curr)) {
      result = cache.get(curr);
      break;
    }
    visited.push(curr);
    const style = window.getComputedStyle(curr);
    if (
      !isTransparentColor(style.backgroundColor) ||
      style.backgroundImage !== "none" ||
      style.boxShadow !== "none" ||
      hasFullBoxBorder(style)
    ) {
      result = true;
      break;
    }
    curr = curr.parentElement;
  }

  if (cache) {
    for (let i = 0; i < visited.length; i++) {
      cache.set(visited[i], result);
    }
  }
  return result;
}

function resolvePointerTarget(event) {
  let target = event?.target ?? null;
  if (
    typeof document !== "undefined" &&
    (!target ||
      target === document ||
      target === document.documentElement ||
      target === document.body) &&
    typeof event?.clientX === "number" &&
    typeof event?.clientY === "number"
  ) {
    const under = document.elementFromPoint(event.clientX, event.clientY);
    if (under) target = under;
  }
  return target;
}

export default function InteractiveBackground() {
  const rootRef = useRef(null);
  const exclusionRectsRef = useRef([]);
  const dotGridEngineRef = useRef(null);
  const { pathname } = useLocation();
  const [isDark, setIsDark] = useState(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : true,
  );
  const [inFooter, setInFooter] = useState(false);
  const [modalOpen, setModalOpen] = useState(() => hasOpenModalOrOverlay());
  const [isThemeTransitioning, setIsThemeTransitioning] = useState(false);

  const shouldTriggerHover = useCallback((event) => {
    if (hasOpenModalOrOverlay()) return false;
    const target = resolvePointerTarget(event);
    if (
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("is-theme-transitioning") &&
      (!target ||
        target === document ||
        target === document.documentElement ||
        target === document.body)
    ) {
      return false;
    }
    return !isInsideUiComponent(target);
  }, []);

  const shouldTriggerShock = useCallback((event) => {
    if (hasOpenModalOrOverlay()) return false;
    const target = resolvePointerTarget(event);
    if (
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("is-theme-transitioning") &&
      (!target ||
        target === document ||
        target === document.documentElement ||
        target === document.body)
    ) {
      return false;
    }
    return !isNonBackgroundShockTarget(target);
  }, []);

  // Sync dot grid palette with active theme (.dark on <html>)
  useEffect(() => {
    if (typeof document === "undefined") return;

    const rootEl = document.documentElement;
    const syncTheme = () => {
      setIsDark((prev) => {
        const next = rootEl.classList.contains("dark");
        return prev === next ? prev : next;
      });
    };

    const handleThemeEvent = (e) => {
      const next =
        typeof e?.detail?.isDark === "boolean"
          ? e.detail.isDark
          : rootEl.classList.contains("dark");
      const transitioning = Boolean(
        e?.detail?.transitioning ??
          rootEl.classList.contains("is-theme-transitioning"),
      );
      flushSync(() => {
        setIsDark((prev) => (prev === next ? prev : next));
        setIsThemeTransitioning((prev) =>
          prev === transitioning ? prev : transitioning,
        );
      });
    };

    const handleThemeTransitionEnd = () => {
      setIsThemeTransitioning(false);
    };

    syncTheme();

    window.addEventListener("efp-theme-change", handleThemeEvent);
    window.addEventListener("efp-theme-transition-end", handleThemeTransitionEnd);
    const observer = new MutationObserver(syncTheme);
    observer.observe(rootEl, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => {
      window.removeEventListener("efp-theme-change", handleThemeEvent);
      window.removeEventListener(
        "efp-theme-transition-end",
        handleThemeTransitionEnd,
      );
      observer.disconnect();
    };
  }, []);

  // Track open modals/dialogs/drawers so background hover & click pause cleanly
  useEffect(() => {
    if (typeof document === "undefined") return;

    const syncModalState = () => {
      const nextOpen = hasOpenModalOrOverlay();
      setModalOpen((prev) => (prev === nextOpen ? prev : nextOpen));
    };

    syncModalState();

    const observer = new MutationObserver(syncModalState);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["role", "aria-modal", "style"],
    });

    return () => observer.disconnect();
  }, [pathname]);

  // Clip background cleanly above the footer and pause pointer effects inside it
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === "undefined") return;

    let clipRafId = null;
    let lastClientY = -1;
    let overFooterState = false;

    const getFooterTop = () => {
      const footer = document.querySelector("footer");
      if (!footer) return window.innerHeight;
      return footer.getBoundingClientRect().top;
    };

    const updateFooterState = (nextOverFooter) => {
      if (nextOverFooter !== overFooterState) {
        overFooterState = nextOverFooter;
        setInFooter(nextOverFooter);
      }
    };

    const updateClip = () => {
      clipRafId = null;
      const footerTop = getFooterTop();
      const clipBottom = Math.max(0, window.innerHeight - footerTop);
      if (clipBottom > 0) {
        root.style.clipPath = `inset(0 0 ${clipBottom.toFixed(1)}px 0)`;
      } else {
        root.style.clipPath = "none";
      }
      if (lastClientY >= 0) {
        updateFooterState(lastClientY >= footerTop);
      }
    };

    const scheduleClip = () => {
      if (clipRafId === null) {
        clipRafId = requestAnimationFrame(updateClip);
      }
    };

    const isInsideFooterTarget = (target) =>
      target instanceof Element && Boolean(target.closest("footer"));

    const handlePointerActivity = (e) => {
      lastClientY = e.clientY;
      const overFooter =
        isInsideFooterTarget(e.target) || e.clientY >= getFooterTop();
      updateFooterState(overFooter);
    };

    const handlePointerLeave = () => {
      lastClientY = -1;
      updateFooterState(false);
    };

    // Initial clip sync (plus next frame for lazy route mounts)
    updateClip();
    const initialFrame = requestAnimationFrame(updateClip);

    let resizeObserver = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(scheduleClip);
      resizeObserver.observe(document.documentElement);
      const footer = document.querySelector("footer");
      if (footer) resizeObserver.observe(footer);
    }

    window.addEventListener("pointermove", handlePointerActivity, {
      passive: true,
    });
    window.addEventListener("pointerdown", handlePointerActivity, {
      passive: true,
    });
    window.addEventListener("blur", handlePointerLeave);
    window.addEventListener("scroll", scheduleClip, { passive: true });
    window.addEventListener("resize", scheduleClip, { passive: true });

    return () => {
      cancelAnimationFrame(initialFrame);
      if (resizeObserver) resizeObserver.disconnect();
      if (clipRafId !== null) cancelAnimationFrame(clipRafId);
      window.removeEventListener("pointermove", handlePointerActivity);
      window.removeEventListener("pointerdown", handlePointerActivity);
      window.removeEventListener("blur", handlePointerLeave);
      window.removeEventListener("scroll", scheduleClip);
      window.removeEventListener("resize", scheduleClip);
    };
  }, [pathname]);

  // Keep background dots clear behind standalone text blocks (outside UI components)
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    let syncRafId = null;
    let typewriterRafId = null;
    let pendingFullSyncAfterTransition = false;
    const staticRectsRef = { current: [] };
    const typewriterRectsRef = { current: [] };
    const PAD_X = 10;
    const PAD_Y = 6;
    const CULL_MARGIN = 24;

    const pushClientRects = (targetRects, range, vw, vh) => {
      const clientRects = range.getClientRects();
      for (let i = 0; i < clientRects.length; i++) {
        const r = clientRects[i];
        if (r.width < 1 || r.height < 1) continue;
        if (
          r.bottom + CULL_MARGIN < 0 ||
          r.top - CULL_MARGIN > vh ||
          r.right + CULL_MARGIN < 0 ||
          r.left - CULL_MARGIN > vw
        ) {
          continue;
        }
        targetRects.push({
          left: r.left - PAD_X,
          top: r.top - PAD_Y,
          right: r.right + PAD_X,
          bottom: r.bottom + PAD_Y,
        });
      }
    };

    const commitExclusionRects = () => {
      const staticRects = staticRectsRef.current;
      const twRects = typewriterRectsRef.current;
      exclusionRectsRef.current =
        twRects.length > 0 ? staticRects.concat(twRects) : staticRects;
      dotGridEngineRef.current?.renderOnly?.();
    };

    const measureTypewriterRects = (mainEl) => {
      const twEl = mainEl.querySelector("[data-efp-typewriter]");
      if (!twEl) {
        typewriterRectsRef.current = [];
        return;
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const range = document.createRange();
      const rects = [];
      const textTarget = twEl.firstElementChild || twEl;
      if (textTarget.textContent && textTarget.textContent.trim().length > 0) {
        range.selectNodeContents(textTarget);
        pushClientRects(rects, range, vw, vh);
      }
      typewriterRectsRef.current = rects;
    };

    const updateTypewriterOnly = () => {
      typewriterRafId = null;
      if (document.documentElement.classList.contains("is-theme-transitioning")) {
        return;
      }
      const mainEl = document.querySelector("main");
      if (!mainEl) return;
      measureTypewriterRects(mainEl);
      commitExclusionRects();
    };

    const updateExclusionRects = () => {
      syncRafId = null;
      if (document.documentElement.classList.contains("is-theme-transitioning")) {
        pendingFullSyncAfterTransition = true;
        return;
      }
      pendingFullSyncAfterTransition = false;
      const mainEl = document.querySelector("main");
      if (!mainEl) {
        staticRectsRef.current = [];
        typewriterRectsRef.current = [];
        exclusionRectsRef.current = [];
        dotGridEngineRef.current?.renderOnly?.();
        return;
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const range = document.createRange();
      const rects = [];
      const opaqueCache = new Map();
      const walker = document.createTreeWalker(mainEl, NodeFilter.SHOW_TEXT);

      let textNode = walker.nextNode();
      while (textNode) {
        if (textNode.nodeValue && textNode.nodeValue.trim().length > 0) {
          const parent = textNode.parentElement;
          if (
            parent &&
            !parent.closest(".sr-only, [hidden], [data-efp-typewriter]") &&
            !isInsideOpaqueComponent(parent, mainEl, opaqueCache)
          ) {
            const pStyle = window.getComputedStyle(parent);
            if (
              pStyle.display !== "none" &&
              pStyle.visibility !== "hidden" &&
              parseFloat(pStyle.opacity) > 0
            ) {
              range.selectNodeContents(textNode);
              pushClientRects(rects, range, vw, vh);
            }
          }
        }
        textNode = walker.nextNode();
      }

      staticRectsRef.current = rects;
      measureTypewriterRects(mainEl);
      commitExclusionRects();
    };

    const scheduleExclusionSync = () => {
      if (syncRafId === null) {
        syncRafId = requestAnimationFrame(updateExclusionRects);
      }
    };

    const scheduleTypewriterSync = () => {
      if (typewriterRafId === null && syncRafId === null) {
        typewriterRafId = requestAnimationFrame(updateTypewriterOnly);
      }
    };

    const handleMutations = (mutations) => {
      let onlyTypewriterChanged = mutations.length > 0;
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        const targetEl =
          m.target.nodeType === 1 ? m.target : m.target.parentElement;
        if (!targetEl || !targetEl.closest("[data-efp-typewriter]")) {
          onlyTypewriterChanged = false;
          break;
        }
      }
      if (onlyTypewriterChanged) {
        scheduleTypewriterSync();
      } else {
        scheduleExclusionSync();
      }
    };

    const handleTransitionEnd = () => {
      if (pendingFullSyncAfterTransition) {
        scheduleExclusionSync();
      } else {
        scheduleTypewriterSync();
      }
    };

    updateExclusionRects();
    const initialSyncFrame = requestAnimationFrame(updateExclusionRects);
    document.fonts?.ready?.then(scheduleExclusionSync).catch(() => {});

    const mainEl = document.querySelector("main");
    let resizeObserver = null;
    if (typeof ResizeObserver !== "undefined" && mainEl) {
      resizeObserver = new ResizeObserver(scheduleExclusionSync);
      resizeObserver.observe(mainEl);
    }

    let mutationObserver = null;
    if (typeof MutationObserver !== "undefined" && mainEl) {
      mutationObserver = new MutationObserver(handleMutations);
      mutationObserver.observe(mainEl, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["hidden", "aria-hidden"],
      });
    }

    window.addEventListener("efp-theme-transition-end", handleTransitionEnd);
    window.addEventListener("scroll", scheduleExclusionSync, { passive: true });
    window.addEventListener("resize", scheduleExclusionSync, { passive: true });

    return () => {
      cancelAnimationFrame(initialSyncFrame);
      if (syncRafId !== null) cancelAnimationFrame(syncRafId);
      if (typewriterRafId !== null) cancelAnimationFrame(typewriterRafId);
      if (resizeObserver) resizeObserver.disconnect();
      if (mutationObserver) mutationObserver.disconnect();
      window.removeEventListener("efp-theme-transition-end", handleTransitionEnd);
      window.removeEventListener("scroll", scheduleExclusionSync);
      window.removeEventListener("resize", scheduleExclusionSync);
    };
  }, [pathname]);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="efp-bg-root select-none"
    >
      {/* Gentle drifting ambient luminance (zero blur filter cost) */}
      <div className="efp-bg-ambient-orb absolute -top-28 left-1/2 -translate-x-1/2 w-[min(110vw,860px)] h-[min(68vh,540px)]" />

      {/* Interactive WebGL2 DotGrid with soft top/bottom edge mask */}
      <div className="efp-bg-mask-edge absolute inset-0">
        <DotGrid
          baseColor={isDark ? "#62626d" : "#8c806c"}
          activeColor={isDark ? "#fafafa" : "#1c1917"}
          shape="circle"
          dotSize={4}
          gap={36}
          proximity={145}
          strength={0.9}
          bounce={0.55}
          tension={0.35}
          returnDuration={0.85}
          shockRadius={280}
          shockStrength={4}
          swell={0.65}
          stretch={0.45}
          glow={isDark ? 0.45 : 0.25}
          fade={0.12}
          opacity={isDark ? 0.55 : 0.52}
          intro={true}
          paused={isThemeTransitioning}
          mouseInteraction={!inFooter && !modalOpen}
          clickShock={!inFooter && !modalOpen}
          shouldTriggerHover={shouldTriggerHover}
          shouldTriggerShock={shouldTriggerShock}
          exclusionRectsRef={exclusionRectsRef}
          engineHandleRef={dotGridEngineRef}
        />
      </div>
    </div>
  );
}
