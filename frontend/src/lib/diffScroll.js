/**
 * Pure viewport-geometry helpers for synchronizing DiffViewer's active change
 * indicator and floating jump bar with the user's scroll position.
 */

/**
 * Measure the bottom Y coordinate of the sticky site header when it is pinned
 * at the top of the viewport. Returns 0 when no sticky top header is present.
 *
 * @param {Document | null | undefined} doc
 * @returns {number}
 */
export function getStickyHeaderBottom(doc) {
  if (!doc || typeof doc.querySelector !== 'function') return 0;
  const header = doc.querySelector('header');
  if (!header || typeof header.getBoundingClientRect !== 'function') return 0;

  const headerRect = header.getBoundingClientRect();
  // Only treat header as a top obstruction when it is pinned near y=0
  if (headerRect.top > 2 || headerRect.bottom <= 0) {
    return 0;
  }

  // Prefer the inner top bar so an expanded mobile drawer does not skew the height
  const bar = header.firstElementChild;
  const barRect =
    bar && typeof bar.getBoundingClientRect === 'function'
      ? bar.getBoundingClientRect()
      : headerRect;

  if (barRect.bottom <= 0) return 0;
  return Math.min(160, Math.max(0, barRect.bottom));
}

/**
 * Determine whether the inline diff controls bar (whose jump control sits near
 * its bottom edge) has scrolled above or behind the sticky header.
 *
 * Returns false when the controls bar is visible or still below the viewport.
 *
 * @param {{ top: number, bottom: number } | null | undefined} controlsRect
 * @param {number} [headerBottom=0]
 * @returns {boolean}
 */
export function isControlsBarScrolledPast(controlsRect, headerBottom = 0) {
  if (!controlsRect) return false;
  // Leave a small margin (~12px padding-bottom) so the floating bar appears
  // right as the inline jump buttons begin clipping under the sticky header.
  const threshold = Math.max(0, headerBottom) + 12;
  return controlsRect.bottom <= threshold;
}

/**
 * Compute the 0-based index of the change card that corresponds to the current
 * viewport scroll position.
 *
 * Uses a steady reading line (~35% down the visible area below the sticky
 * header) through the body of the diff so scrolling down and scrolling up cross
 * each card boundary symmetrically. Near the bottom of the page, the anchor
 * smoothly sweeps toward the bottom of the viewport so short trailing cards
 * on PC or mobile are still reached before scroll hits maxScroll.
 *
 * @param {Array<{ top: number, bottom: number } | null | undefined>} rects
 * @param {object} [viewport]
 * @param {number} [viewport.headerBottom=0]
 * @param {number} [viewport.viewportHeight=0]
 * @param {number} [viewport.scrollY=0]
 * @param {number} [viewport.maxScroll=0]
 * @returns {number}
 */
export function computeActiveChangeIndex(
  rects,
  { headerBottom = 0, viewportHeight = 0, scrollY = 0, maxScroll = 0 } = {},
) {
  if (!Array.isArray(rects) || rects.length === 0) return 0;
  if (rects.length === 1) return 0;

  const visibleTop = Math.max(0, headerBottom);
  const visibleBottom = Math.max(visibleTop + 1, viewportHeight || 1);
  const visibleHeight = visibleBottom - visibleTop;

  const baseAnchor = visibleTop + visibleHeight * 0.35;
  const bottomAnchor = Math.max(baseAnchor, visibleBottom - 24);

  const safeMaxScroll = Math.max(0, maxScroll);
  const clampedScroll = Math.max(0, Math.min(safeMaxScroll, scrollY));
  const remainingScroll = safeMaxScroll - clampedScroll;
  const tailZone = Math.min(visibleHeight * 0.65, safeMaxScroll);

  let anchorY = baseAnchor;
  if (tailZone > 0 && remainingScroll < tailZone) {
    const progress = 1 - remainingScroll / tailZone;
    anchorY = baseAnchor + progress * (bottomAnchor - baseAnchor);
  }

  let bestIdx = 0;
  let bestDist = Infinity;

  for (let i = 0; i < rects.length; i++) {
    const rect = rects[i];
    if (!rect) continue;
    const { top, bottom } = rect;
    if (top <= anchorY && anchorY <= bottom) {
      return i;
    }
    const dist = anchorY < top ? top - anchorY : anchorY - bottom;
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }

  return bestIdx;
}
