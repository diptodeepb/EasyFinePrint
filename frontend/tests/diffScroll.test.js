import assert from 'node:assert/strict';
import test from 'node:test';

import {
  computeActiveChangeIndex,
  getStickyHeaderBottom,
  isControlsBarScrolledPast,
} from '../src/lib/diffScroll.js';

function makeStackedRects(heights, startTop, gap = 14) {
  const rects = [];
  let cursor = startTop;
  for (const h of heights) {
    rects.push({ top: cursor, bottom: cursor + h });
    cursor += h + gap;
  }
  return rects;
}

function shiftRects(rects, scrollY) {
  return rects.map((r) => ({ top: r.top - scrollY, bottom: r.bottom - scrollY }));
}

test('computeActiveChangeIndex returns 0 for empty or single-card lists', () => {
  assert.equal(computeActiveChangeIndex([], { viewportHeight: 800 }), 0);
  assert.equal(
    computeActiveChangeIndex([{ top: 200, bottom: 320 }], { viewportHeight: 800 }),
    0,
  );
});

test('computeActiveChangeIndex tracks scrolling down and back up symmetrically (mobile viewport)', () => {
  // Mobile: 667px tall viewport, 60px sticky header, 5 cards of varying heights
  const docRects = makeStackedRects([220, 340, 180, 420, 200], 300, 14);
  const footerHeight = 420;
  const docHeight = docRects.at(-1).bottom + footerHeight;
  const viewportHeight = 667;
  const maxScroll = docHeight - viewportHeight;
  const headerBottom = 60;

  const downIndices = [];
  for (let y = 0; y <= maxScroll; y += 120) {
    downIndices.push(
      computeActiveChangeIndex(shiftRects(docRects, y), {
        headerBottom,
        viewportHeight,
        scrollY: y,
        maxScroll,
      }),
    );
  }

  // Starts at first card and reaches last card
  assert.equal(downIndices[0], 0);
  assert.equal(downIndices.at(-1), docRects.length - 1);

  // Monotonically non-decreasing while scrolling down
  for (let i = 1; i < downIndices.length; i++) {
    assert.ok(
      downIndices[i] >= downIndices[i - 1],
      `Expected monotonic increase at step ${i}: ${downIndices}`,
    );
  }

  // Scrolling back up at the exact same offsets produces identical indices
  for (let step = 0, y = 0; y <= maxScroll; y += 120, step++) {
    const upIdx = computeActiveChangeIndex(shiftRects(docRects, y), {
      headerBottom,
      viewportHeight,
      scrollY: y,
      maxScroll,
    });
    assert.equal(upIdx, downIndices[step]);
  }
});

test('computeActiveChangeIndex reaches trailing short cards on tall PC viewport', () => {
  // Desktop 1080p viewport with short side-by-side cards and compact footer
  const docRects = makeStackedRects([100, 100, 100, 100, 100, 100], 520, 14);
  const footerHeight = 260;
  const viewportHeight = 1000;
  const docHeight = docRects.at(-1).bottom + footerHeight;
  const maxScroll = Math.max(0, docHeight - viewportHeight);

  assert.equal(
    computeActiveChangeIndex(shiftRects(docRects, 0), {
      headerBottom: 60,
      viewportHeight,
      scrollY: 0,
      maxScroll,
    }),
    0,
  );

  assert.equal(
    computeActiveChangeIndex(shiftRects(docRects, maxScroll), {
      headerBottom: 60,
      viewportHeight,
      scrollY: maxScroll,
      maxScroll,
    }),
    docRects.length - 1,
  );
});

test('computeActiveChangeIndex handles iOS rubber-band overscroll and sparse refs', () => {
  // Negative overscroll at top stays on card 0
  assert.equal(
    computeActiveChangeIndex(
      [
        { top: 200, bottom: 380 },
        null,
        { top: 410, bottom: 650 },
      ],
      {
        headerBottom: 60,
        viewportHeight: 700,
        scrollY: -40,
        maxScroll: 1000,
      },
    ),
    0,
  );

  // Overscroll beyond maxScroll still picks last valid card
  assert.equal(
    computeActiveChangeIndex(
      [
        { top: -300, bottom: -100 },
        null,
        { top: 100, bottom: 320 },
      ],
      {
        headerBottom: 60,
        viewportHeight: 700,
        scrollY: 1120,
        maxScroll: 1000,
      },
    ),
    2,
  );
});

test('isControlsBarScrolledPast hides floating bar while toolbar is visible or below fold', () => {
  // Below viewport (top of page before reaching diff)
  assert.equal(isControlsBarScrolledPast({ top: 900, bottom: 1020 }, 60), false);
  // Visible below sticky header
  assert.equal(isControlsBarScrolledPast({ top: 80, bottom: 200 }, 60), false);
  // Clipping into sticky header (bottom <= 60 + 12)
  assert.equal(isControlsBarScrolledPast({ top: -40, bottom: 72 }, 60), true);
  // Fully scrolled past top
  assert.equal(isControlsBarScrolledPast({ top: -300, bottom: -180 }, 60), true);
  assert.equal(isControlsBarScrolledPast(null, 60), false);
});

test('getStickyHeaderBottom measures inner header bar and ignores expanded mobile drawers', () => {
  const mockDoc = {
    querySelector: (sel) => {
      if (sel !== 'header') return null;
      return {
        getBoundingClientRect: () => ({ top: 0, bottom: 420 }),
        firstElementChild: {
          getBoundingClientRect: () => ({ top: 0, bottom: 60 }),
        },
      };
    },
  };
  assert.equal(getStickyHeaderBottom(mockDoc), 60);
  assert.equal(getStickyHeaderBottom(null), 0);
});
