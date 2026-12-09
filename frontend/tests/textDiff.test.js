import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeInlineDiff,
  buildCollapsedLinePairs,
  buildFullSourceBlocks,
  expandChangesToSeparateHunks,
  myersOpcodes,
} from '../src/lib/textDiff.js';

test('computeInlineDiff highlights only changed words in red and green', () => {
  const { oldSegments, newSegments, unifiedSegments } = computeInlineDiff(
    'You must provide 30 days advance notice.',
    'You must provide 14 days advance notice.',
  );

  assert.deepEqual(oldSegments, [
    { type: 'equal', text: 'You must provide ' },
    { type: 'removed', text: '30' },
    { type: 'equal', text: ' days advance notice.' },
  ]);

  assert.deepEqual(newSegments, [
    { type: 'equal', text: 'You must provide ' },
    { type: 'added', text: '14' },
    { type: 'equal', text: ' days advance notice.' },
  ]);

  assert.deepEqual(unifiedSegments, [
    { type: 'equal', text: 'You must provide ' },
    { type: 'removed', text: '30' },
    { type: 'added', text: '14' },
    { type: 'equal', text: ' days advance notice.' },
  ]);
});

test('computeInlineDiff refines similar single-token edits to character precision', () => {
  const res1 = computeInlineDiff('Each user receives updates.', 'Each users receives updates.');
  assert.deepEqual(res1.oldSegments, [
    { type: 'equal', text: 'Each user receives updates.' },
  ]);
  assert.deepEqual(res1.newSegments, [
    { type: 'equal', text: 'Each user' },
    { type: 'added', text: 's' },
    { type: 'equal', text: ' receives updates.' },
  ]);

  const res2 = computeInlineDiff('Effective 2025.', 'Effective 2026.');
  assert.deepEqual(res2.oldSegments, [
    { type: 'equal', text: 'Effective 202' },
    { type: 'removed', text: '5' },
    { type: 'equal', text: '.' },
  ]);
  assert.deepEqual(res2.newSegments, [
    { type: 'equal', text: 'Effective 202' },
    { type: 'added', text: '6' },
    { type: 'equal', text: '.' },
  ]);
});

test('computeInlineDiff avoids fragmenting dissimilar whole words', () => {
  const { oldSegments, newSegments } = computeInlineDiff(
    'Updated in January.',
    'Updated in February.',
  );

  assert.deepEqual(oldSegments, [
    { type: 'equal', text: 'Updated in ' },
    { type: 'removed', text: 'January' },
    { type: 'equal', text: '.' },
  ]);
  assert.deepEqual(newSegments, [
    { type: 'equal', text: 'Updated in ' },
    { type: 'added', text: 'February' },
    { type: 'equal', text: '.' },
  ]);
});

test('computeInlineDiff merges spaces trapped between adjacent changed words', () => {
  const { oldSegments, newSegments } = computeInlineDiff(
    'We retain quick brown records.',
    'We retain slow red records.',
  );

  assert.deepEqual(oldSegments, [
    { type: 'equal', text: 'We retain ' },
    { type: 'removed', text: 'quick brown' },
    { type: 'equal', text: ' records.' },
  ]);
  assert.deepEqual(newSegments, [
    { type: 'equal', text: 'We retain ' },
    { type: 'added', text: 'slow red' },
    { type: 'equal', text: ' records.' },
  ]);
});

test('computeInlineDiff handles pure additions, pure removals, and identical text', () => {
  assert.deepEqual(computeInlineDiff('', 'New clause'), {
    oldSegments: [],
    newSegments: [{ type: 'added', text: 'New clause' }],
    unifiedSegments: [{ type: 'added', text: 'New clause' }],
  });

  assert.deepEqual(computeInlineDiff('Old clause', ''), {
    oldSegments: [{ type: 'removed', text: 'Old clause' }],
    newSegments: [],
    unifiedSegments: [{ type: 'removed', text: 'Old clause' }],
  });

  assert.deepEqual(computeInlineDiff('Same', 'Same'), {
    oldSegments: [{ type: 'equal', text: 'Same' }],
    newSegments: [{ type: 'equal', text: 'Same' }],
    unifiedSegments: [{ type: 'equal', text: 'Same' }],
  });
});

test('buildCollapsedLinePairs collapses large unchanged line runs while keeping context', () => {
  const unchanged = Array.from({ length: 12 }, (_, idx) => `Line ${idx + 1}`).join('\n');
  const oldText = `Header line\n${unchanged}\nOld ending`;
  const newText = `Header line\n${unchanged}\nNew ending`;

  const hunks = buildCollapsedLinePairs(oldText, newText, {
    contextLines: 2,
    minCollapseLines: 5,
  });

  assert.equal(hunks.some((h) => h.type === 'collapsed'), true);
  const diffHunks = hunks.filter((h) => h.type === 'diff');
  assert.equal(diffHunks.length, 1);
  assert.equal(diffHunks[0].oldText, 'Old ending');
  assert.equal(diffHunks[0].newText, 'New ending');
});

test('buildFullSourceBlocks aligns full documents and correlates backend change metadata', () => {
  const oldDoc = [
    'Section 1: Overview stays identical.',
    'Section 2: Fee is $10 per month.',
    'Section 3: Standard terms apply.',
    'Section 4: Contact us at support@example.com.',
  ].join('\n\n');

  const newDoc = [
    'Section 1: Overview stays identical.',
    'Section 2: Fee is $15 per month.',
    'Section 3: Standard terms apply.',
    'Section 3.5: Added arbitration clause.',
    'Section 4: Contact us at support@example.com.',
  ].join('\n\n');

  const backendChanges = [
    {
      change_id: 'diff_1',
      change_type: 'modification',
      old_text: 'Section 2: Fee is $10 per month.',
      new_text: 'Section 2: Fee is $15 per month.',
      explanation: 'Monthly fee increased from $10 to $15.',
    },
    {
      change_id: 'diff_2',
      change_type: 'addition',
      old_text: null,
      new_text: 'Section 3.5: Added arbitration clause.',
      explanation: 'Added mandatory arbitration.',
    },
  ];

  const blocks = buildFullSourceBlocks(oldDoc, newDoc, backendChanges);
  assert.equal(blocks[0].type, 'equal');
  assert.deepEqual(blocks[0].paragraphs, ['Section 1: Overview stays identical.']);

  assert.equal(blocks[1].type, 'change');
  assert.equal(blocks[1].changeType, 'modification');
  assert.equal(blocks[1].changeId, 'diff_1');
  assert.equal(blocks[1].matchedChange?.explanation, 'Monthly fee increased from $10 to $15.');

  assert.equal(blocks[2].type, 'equal');
  assert.deepEqual(blocks[2].paragraphs, ['Section 3: Standard terms apply.']);

  assert.equal(blocks[3].type, 'change');
  assert.equal(blocks[3].changeType, 'addition');
  assert.equal(blocks[3].changeId, 'diff_2');

  assert.equal(blocks[4].type, 'equal');
  assert.deepEqual(blocks[4].paragraphs, ['Section 4: Contact us at support@example.com.']);
});

test('myersOpcodes handles fallback cleanly when edit distance exceeds maxD', () => {
  const a = Array.from({ length: 20 }, (_, i) => `a${i}`);
  const b = Array.from({ length: 20 }, (_, i) => `b${i}`);
  const ops = myersOpcodes(a, b, { maxD: 4 });
  assert.deepEqual(ops, [{ tag: 'replace', i1: 0, i2: 20, j1: 0, j2: 20 }]);
});

test('expandChangesToSeparateHunks splits coarse legacy changes into all separate diffs', () => {
  const oldCoarse = [
    'Header stays same.',
    'Fee is $10 per month.',
    'Middle clause stays same.',
    'Support email is old@acme.test.',
  ].join('\n');
  const newCoarse = [
    'Header stays same.',
    'Fee is $20 per month.',
    'Middle clause stays same.',
    'Support email is new@acme.test.',
  ].join('\n');

  const legacyChanges = [
    {
      change_id: 'diff_1',
      change_type: 'modification',
      old_text: oldCoarse,
      new_text: newCoarse,
      explanation: 'Updated fee and contact email.',
      significance: 'medium',
    },
  ];

  // Without full source
  const expandedNoFull = expandChangesToSeparateHunks(legacyChanges);
  assert.equal(expandedNoFull.length, 2);
  assert.equal(expandedNoFull[0].old_text, 'Fee is $10 per month.');
  assert.equal(expandedNoFull[0].new_text, 'Fee is $20 per month.');
  assert.equal(expandedNoFull[1].old_text, 'Support email is old@acme.test.');
  assert.equal(expandedNoFull[1].new_text, 'Support email is new@acme.test.');

  // With full source
  const expandedWithFull = expandChangesToSeparateHunks(legacyChanges, oldCoarse, newCoarse);
  assert.equal(expandedWithFull.length, 2);
  assert.equal(expandedWithFull[0].change_id, 'diff_1');
  assert.equal(expandedWithFull[1].change_id, 'diff_2');
});

test('expandChangesToSeparateHunks returns empty without fabrication when changes are empty and snapshots missing', () => {
  assert.deepEqual(expandChangesToSeparateHunks([], null, null), []);
  assert.deepEqual(expandChangesToSeparateHunks([], null, 'Updated text only'), []);
  assert.deepEqual(expandChangesToSeparateHunks([], 'Old text only', null), []);

  // Does not inject 'uncertain' significance fallback tag on diff items
  const expanded = expandChangesToSeparateHunks([], 'Line A\nOld Line B', 'Line A\nNew Line B');
  assert.equal(expanded.length, 1);
  assert.equal(expanded[0].significance, null);
});
