/**
 * Deterministic text diffing utilities for EasyFinePrint.
 * Provides fast Myers diffing, word/character inline highlighting,
 * line alignment, and full-source paragraph alignment.
 */

const TOKEN_RE = /([\p{L}\p{N}_]+|\r?\n|[ \t]+|[^\p{L}\p{N}_\s])/gu;
const WHITESPACE_ONLY_RE = /^[ \t]+$/;

/**
 * Split text into word, whitespace, newline, and punctuation tokens.
 */
export function tokenizeText(text) {
  if (!text) return [];
  return text.match(TOKEN_RE) || [];
}

/**
 * Myers O((N+M)D) sequence diff returning opcodes similar to Python's difflib.SequenceMatcher.
 * Falls back to a single replace opcode on the differing middle slice if edit distance exceeds maxD.
 */
export function myersOpcodes(a, b, { maxD = 2500 } = {}) {
  const nLen = a.length;
  const mLen = b.length;

  let prefix = 0;
  while (prefix < nLen && prefix < mLen && a[prefix] === b[prefix]) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < nLen - prefix &&
    suffix < mLen - prefix &&
    a[nLen - 1 - suffix] === b[mLen - 1 - suffix]
  ) {
    suffix++;
  }

  const opcodes = [];
  if (prefix > 0) {
    opcodes.push({ tag: 'equal', i1: 0, i2: prefix, j1: 0, j2: prefix });
  }

  const aMid = a.slice(prefix, nLen - suffix);
  const bMid = b.slice(prefix, mLen - suffix);
  const N = aMid.length;
  const M = bMid.length;

  if (N > 0 || M > 0) {
    if (N === 0) {
      opcodes.push({ tag: 'insert', i1: prefix, i2: prefix, j1: prefix, j2: nLen === 0 && mLen === 0 ? 0 : mLen - suffix });
    } else if (M === 0) {
      opcodes.push({ tag: 'delete', i1: prefix, i2: nLen - suffix, j1: prefix, j2: prefix });
    } else {
      const midOps = _computeMyersCore(aMid, bMid, maxD);
      for (const op of midOps) {
        opcodes.push({
          tag: op.tag,
          i1: op.i1 + prefix,
          i2: op.i2 + prefix,
          j1: op.j1 + prefix,
          j2: op.j2 + prefix,
        });
      }
    }
  }

  if (suffix > 0) {
    opcodes.push({
      tag: 'equal',
      i1: nLen - suffix,
      i2: nLen,
      j1: mLen - suffix,
      j2: mLen,
    });
  }

  return _mergeAdjacentOpcodes(opcodes);
}

function _computeMyersCore(a, b, maxD) {
  const N = a.length;
  const M = b.length;
  const max = Math.min(N + M, maxD);
  const offset = max;
  let v = new Int32Array(2 * max + 1);
  v.fill(-1);
  v[offset + 1] = 0;

  const trace = [];
  let foundD = -1;

  for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      const idx = offset + k;
      let x;
      if (k === -d || (k !== d && v[idx - 1] < v[idx + 1])) {
        x = v[idx + 1];
      } else {
        x = v[idx - 1] + 1;
      }
      let y = x - k;
      while (x < N && y < M && a[x] === b[y]) {
        x++;
        y++;
      }
      v[idx] = x;
      if (x >= N && y >= M) {
        foundD = d;
        break;
      }
    }
    if (foundD !== -1) break;
  }

  if (foundD === -1) {
    return [{ tag: 'replace', i1: 0, i2: N, j1: 0, j2: M }];
  }

  // Backtrack edit script from foundD down to 0
  let x = N;
  let y = M;
  const edits = [];

  for (let d = foundD; d > 0; d--) {
    const prevV = trace[d];
    const k = x - y;
    let prevK;
    if (k === -d || (k !== d && prevV[offset + k - 1] < prevV[offset + k + 1])) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = prevV[offset + prevK];
    const prevY = prevX - prevK;

    while (x > prevX && y > prevY) {
      edits.push({ type: 'equal', i: x - 1, j: y - 1 });
      x--;
      y--;
    }

    if (x === prevX) {
      edits.push({ type: 'insert', i: prevX, j: prevY });
      y = prevY;
    } else {
      edits.push({ type: 'delete', i: prevX, j: prevY });
      x = prevX;
    }
  }

  while (x > 0 && y > 0) {
    edits.push({ type: 'equal', i: x - 1, j: y - 1 });
    x--;
    y--;
  }

  edits.reverse();

  // Convert per-element edits into grouped opcodes
  const opcodes = [];
  let i = 0;
  let j = 0;
  let idx = 0;

  while (idx < edits.length) {
    if (edits[idx].type === 'equal') {
      const startI = i;
      const startJ = j;
      while (idx < edits.length && edits[idx].type === 'equal') {
        i++;
        j++;
        idx++;
      }
      opcodes.push({ tag: 'equal', i1: startI, i2: i, j1: startJ, j2: j });
    } else {
      const startI = i;
      const startJ = j;
      let hasDel = false;
      let hasIns = false;
      while (idx < edits.length && edits[idx].type !== 'equal') {
        if (edits[idx].type === 'delete') {
          hasDel = true;
          i++;
        } else {
          hasIns = true;
          j++;
        }
        idx++;
      }
      const tag = hasDel && hasIns ? 'replace' : hasDel ? 'delete' : 'insert';
      opcodes.push({ tag, i1: startI, i2: i, j1: startJ, j2: j });
    }
  }

  return opcodes;
}

function _mergeAdjacentOpcodes(opcodes) {
  const merged = [];
  for (const op of opcodes) {
    if (op.i1 === op.i2 && op.j1 === op.j2) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.tag === op.tag) {
      prev.i2 = op.i2;
      prev.j2 = op.j2;
    } else if (
      prev &&
      ((prev.tag === 'delete' && op.tag === 'insert') || (prev.tag === 'insert' && op.tag === 'delete'))
    ) {
      prev.tag = 'replace';
      prev.i2 = op.i2;
      prev.j2 = op.j2;
    } else {
      merged.push({ ...op });
    }
  }
  return merged;
}

/**
 * Refine a single-word/number replacement into character-level segments
 * when the two tokens share a strong prefix/suffix (e.g. "user"->"users", "2025"->"2026").
 */
function _refineTokenPair(oldToken, newToken) {
  if (!oldToken || !newToken || WHITESPACE_ONLY_RE.test(oldToken) || WHITESPACE_ONLY_RE.test(newToken)) {
    return null;
  }

  const aChars = Array.from(oldToken);
  const bChars = Array.from(newToken);
  const minLen = Math.min(aChars.length, bChars.length);
  const maxLen = Math.max(aChars.length, bChars.length);

  let prefix = 0;
  while (prefix < minLen && aChars[prefix] === bChars[prefix]) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    aChars[aChars.length - 1 - suffix] === bChars[bChars.length - 1 - suffix]
  ) {
    suffix++;
  }

  const shared = prefix + suffix;
  if (shared === 0) return null;

  // Refine only if one is a direct prefix/suffix of the other or they share >= 60% of chars
  const isDirectSub = shared === minLen && minLen >= 2;
  const highOverlap = maxLen >= 4 && shared / maxLen >= 0.6;
  if (!isDirectSub && !highOverlap) return null;

  const oldSegs = [];
  const newSegs = [];
  const unifiedSegs = [];

  if (prefix > 0) {
    const pText = aChars.slice(0, prefix).join('');
    oldSegs.push({ type: 'equal', text: pText });
    newSegs.push({ type: 'equal', text: pText });
    unifiedSegs.push({ type: 'equal', text: pText });
  }

  const oldMid = aChars.slice(prefix, aChars.length - suffix).join('');
  const newMid = bChars.slice(prefix, bChars.length - suffix).join('');

  if (oldMid) {
    oldSegs.push({ type: 'removed', text: oldMid });
    unifiedSegs.push({ type: 'removed', text: oldMid });
  }
  if (newMid) {
    newSegs.push({ type: 'added', text: newMid });
    unifiedSegs.push({ type: 'added', text: newMid });
  }

  if (suffix > 0) {
    const sText = aChars.slice(aChars.length - suffix).join('');
    oldSegs.push({ type: 'equal', text: sText });
    newSegs.push({ type: 'equal', text: sText });
    unifiedSegs.push({ type: 'equal', text: sText });
  }

  return { oldSegs, newSegs, unifiedSegs };
}

function _compactSegments(segments) {
  const out = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const prev = out[out.length - 1];
    if (prev && prev.type === seg.type) {
      prev.text += seg.text;
    } else {
      out.push({ type: seg.type, text: seg.text });
    }
  }
  return out;
}

/**
 * Smooth out single inline-whitespace `equal` tokens trapped directly between
 * two changed segments of the same polarity (e.g. "quick" [ ] "brown" -> "quick brown").
 */
function _mergeTrappedSpaces(segments, targetType) {
  const result = [];
  for (let i = 0; i < segments.length; i++) {
    const curr = segments[i];
    const prev = result[result.length - 1];
    const next = segments[i + 1];
    if (
      curr.type === 'equal' &&
      WHITESPACE_ONLY_RE.test(curr.text) &&
      prev?.type === targetType &&
      next?.type === targetType
    ) {
      prev.text += curr.text;
    } else {
      result.push({ ...curr });
    }
  }
  return _compactSegments(result);
}

/**
 * Compute inline word/character diff segments for old vs new text.
 * Returns { oldSegments, newSegments, unifiedSegments }.
 */
export function computeInlineDiff(oldText, newText) {
  const oldStr = oldText || '';
  const newStr = newText || '';

  if (!oldStr && !newStr) {
    return { oldSegments: [], newSegments: [], unifiedSegments: [] };
  }
  if (!oldStr) {
    return {
      oldSegments: [],
      newSegments: [{ type: 'added', text: newStr }],
      unifiedSegments: [{ type: 'added', text: newStr }],
    };
  }
  if (!newStr) {
    return {
      oldSegments: [{ type: 'removed', text: oldStr }],
      newSegments: [],
      unifiedSegments: [{ type: 'removed', text: oldStr }],
    };
  }
  if (oldStr === newStr) {
    return {
      oldSegments: [{ type: 'equal', text: oldStr }],
      newSegments: [{ type: 'equal', text: newStr }],
      unifiedSegments: [{ type: 'equal', text: newStr }],
    };
  }

  const oldTokens = tokenizeText(oldStr);
  const newTokens = tokenizeText(newStr);
  const opcodes = myersOpcodes(oldTokens, newTokens);

  const oldSegments = [];
  const newSegments = [];
  const unifiedSegments = [];

  for (const op of opcodes) {
    if (op.tag === 'equal') {
      const txt = oldTokens.slice(op.i1, op.i2).join('');
      oldSegments.push({ type: 'equal', text: txt });
      newSegments.push({ type: 'equal', text: txt });
      unifiedSegments.push({ type: 'equal', text: txt });
    } else if (op.tag === 'delete') {
      const txt = oldTokens.slice(op.i1, op.i2).join('');
      oldSegments.push({ type: 'removed', text: txt });
      unifiedSegments.push({ type: 'removed', text: txt });
    } else if (op.tag === 'insert') {
      const txt = newTokens.slice(op.j1, op.j2).join('');
      newSegments.push({ type: 'added', text: txt });
      unifiedSegments.push({ type: 'added', text: txt });
    } else if (op.tag === 'replace') {
      const oldSlice = oldTokens.slice(op.i1, op.i2);
      const newSlice = newTokens.slice(op.j1, op.j2);

      if (oldSlice.length === 1 && newSlice.length === 1) {
        const refined = _refineTokenPair(oldSlice[0], newSlice[0]);
        if (refined) {
          oldSegments.push(...refined.oldSegs);
          newSegments.push(...refined.newSegs);
          unifiedSegments.push(...refined.unifiedSegs);
          continue;
        }
      }

      const oldChunk = oldSlice.join('');
      const newChunk = newSlice.join('');
      if (oldChunk) {
        oldSegments.push({ type: 'removed', text: oldChunk });
        unifiedSegments.push({ type: 'removed', text: oldChunk });
      }
      if (newChunk) {
        newSegments.push({ type: 'added', text: newChunk });
        unifiedSegments.push({ type: 'added', text: newChunk });
      }
    }
  }

  return {
    oldSegments: _mergeTrappedSpaces(_compactSegments(oldSegments), 'removed'),
    newSegments: _mergeTrappedSpaces(_compactSegments(newSegments), 'added'),
    unifiedSegments: _compactSegments(unifiedSegments),
  };
}

/**
 * Split a change block into sub-hunks if it contains many lines with large unchanged runs.
 * For compact blocks (<= 8 lines or no large unchanged runs), returns a single diff chunk.
 */
export function buildCollapsedLinePairs(
  oldText,
  newText,
  { contextLines = 2, minCollapseLines = 5 } = {},
) {
  const oldStr = oldText || '';
  const newStr = newText || '';
  const oldLines = oldStr ? oldStr.split('\n') : [];
  const newLines = newStr ? newStr.split('\n') : [];

  if (oldLines.length <= 8 && newLines.length <= 8) {
    return [{ type: 'diff', oldText: oldStr, newText: newStr }];
  }

  const opcodes = myersOpcodes(oldLines, newLines);
  const hasLargeEqual = opcodes.some(
    (op) => op.tag === 'equal' && op.i2 - op.i1 >= minCollapseLines + contextLines * 2,
  );

  if (!hasLargeEqual) {
    return [{ type: 'diff', oldText: oldStr, newText: newStr }];
  }

  const items = [];
  for (let idx = 0; idx < opcodes.length; idx++) {
    const op = opcodes[idx];
    if (op.tag === 'equal') {
      const count = op.i2 - op.i1;
      const isFirst = idx === 0;
      const isLast = idx === opcodes.length - 1;
      const lead = isFirst ? 0 : Math.min(contextLines, count);
      const trail = isLast ? 0 : Math.min(contextLines, count - lead);
      const hidden = count - lead - trail;

      if (hidden >= minCollapseLines) {
        if (lead > 0) {
          const text = oldLines.slice(op.i1, op.i1 + lead).join('\n');
          items.push({ type: 'equal', oldText: text, newText: text });
        }
        items.push({ type: 'collapsed', count: hidden });
        if (trail > 0) {
          const text = oldLines.slice(op.i2 - trail, op.i2).join('\n');
          items.push({ type: 'equal', oldText: text, newText: text });
        }
      } else {
        const text = oldLines.slice(op.i1, op.i2).join('\n');
        items.push({ type: 'equal', oldText: text, newText: text });
      }
    } else {
      const oldChunk = op.i1 < op.i2 ? oldLines.slice(op.i1, op.i2).join('\n') : '';
      const newChunk = op.j1 < op.j2 ? newLines.slice(op.j1, op.j2).join('\n') : '';
      items.push({ type: 'diff', oldText: oldChunk, newText: newChunk });
    }
  }

  // Merge adjacent equal + diff? Keep them cleanly separated or merge contiguous equal blocks
  const merged = [];
  for (const item of items) {
    const prev = merged[merged.length - 1];
    if (item.type === 'equal' && prev?.type === 'equal') {
      prev.oldText += '\n' + item.oldText;
      prev.newText += '\n' + item.newText;
    } else {
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Split full policy text into non-empty logical lines/paragraphs matching backend diff_engine.
 */
export function splitIntoParagraphs(text) {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * Find backend change metadata entries that match or overlap a diff chunk.
 */
function _matchBackendChanges(changes, changeType, oldChunk, newChunk, usedChangeIdx) {
  for (let idx = 0; idx < changes.length; idx++) {
    if (usedChangeIdx.has(idx)) continue;
    const chg = changes[idx];
    if (
      chg.change_type === changeType &&
      (chg.old_text || '') === oldChunk &&
      (chg.new_text || '') === newChunk
    ) {
      usedChangeIdx.add(idx);
      return [chg];
    }
  }

  const matched = [];
  for (let idx = 0; idx < changes.length; idx++) {
    const chg = changes[idx];
    const chgOld = chg.old_text || '';
    const chgNew = chg.new_text || '';
    const exactMatch = chgOld === oldChunk && chgNew === newChunk;
    const chunkInChg =
      (oldChunk ? chgOld.includes(oldChunk) : true) &&
      (newChunk ? chgNew.includes(newChunk) : true) &&
      Boolean(oldChunk || newChunk);
    const chgInChunk =
      (chgOld ? oldChunk.includes(chgOld) : true) &&
      (chgNew ? newChunk.includes(chgNew) : true) &&
      Boolean(chgOld || chgNew);

    if (exactMatch || chgInChunk || chunkInChg) {
      usedChangeIdx.add(idx);
      matched.push(chg);
    }
  }
  return matched;
}

/**
 * Align two full policy versions line/paragraph-by-line and correlate changed blocks
 * with backend `changes` metadata.
 */
export function buildFullSourceBlocks(oldFullText, newFullText, changes = []) {
  const oldParas = splitIntoParagraphs(oldFullText);
  const newParas = splitIntoParagraphs(newFullText);

  if (oldParas.length === 0 && newParas.length === 0) {
    return [];
  }

  const opcodes = myersOpcodes(oldParas, newParas);
  const blocks = [];
  const usedChangeIdx = new Set();
  const seenParentMetadata = new Set();
  let changeCounter = 1;

  for (const op of opcodes) {
    if (op.tag === 'equal') {
      blocks.push({
        type: 'equal',
        paragraphs: oldParas.slice(op.i1, op.i2),
      });
      continue;
    }

    const oldChunk = op.i1 < op.i2 ? oldParas.slice(op.i1, op.i2).join('\n') : '';
    const newChunk = op.j1 < op.j2 ? newParas.slice(op.j1, op.j2).join('\n') : '';
    const changeType =
      op.tag === 'replace' ? 'modification' : op.tag === 'delete' ? 'removal' : 'addition';

    const matchedChanges = _matchBackendChanges(changes, changeType, oldChunk, newChunk, usedChangeIdx);
    const primaryCandidate = matchedChanges[0] || null;
    // Attach parent coarse explanation once on the first split hunk if a coarse backend item covered multiple hunks
    const isExactMatch =
      primaryCandidate &&
      (primaryCandidate.old_text || '') === oldChunk &&
      (primaryCandidate.new_text || '') === newChunk;
    const primaryChange =
      primaryCandidate && (isExactMatch || !seenParentMetadata.has(primaryCandidate.change_id))
        ? primaryCandidate
        : null;
    if (primaryCandidate && !isExactMatch) {
      seenParentMetadata.add(primaryCandidate.change_id);
    }

    blocks.push({
      type: 'change',
      changeId: isExactMatch && primaryCandidate?.change_id ? primaryCandidate.change_id : `diff_${changeCounter}`,
      changeType,
      oldText: oldChunk,
      newText: newChunk,
      matchedChange: primaryChange,
      matchedChanges: primaryChange ? matchedChanges : [],
    });
    changeCounter++;
  }

  return blocks;
}

/**
 * Split any coarse change object (e.g. legacy single-\n snapshot saved as one diff_1)
 * into separate isolated diff items.
 */
export function expandChangesToSeparateHunks(changes = [], oldFullText = null, newFullText = null) {
  if (oldFullText !== null && newFullText !== null) {
    const blocks = buildFullSourceBlocks(oldFullText, newFullText, changes);
    const changeBlocks = blocks.filter((b) => b.type === 'change');
    if (changeBlocks.length > 0) {
      return changeBlocks.map((b, idx) => ({
        change_id: b.changeId || `diff_${idx + 1}`,
        change_type: b.changeType,
        old_text: b.oldText || null,
        new_text: b.newText || null,
        explanation: b.matchedChange?.explanation || null,
        possible_implication: b.matchedChange?.possible_implication || null,
        uncertainty: b.matchedChange?.uncertainty || null,
        significance:
          b.matchedChange?.significance && b.matchedChange.significance !== 'uncertain'
            ? b.matchedChange.significance
            : null,
      }));
    }
  }

  const expanded = [];
  let fallbackIdx = 1;

  for (const chg of changes) {
    const oldLines = chg.old_text ? splitIntoParagraphs(chg.old_text) : [];
    const newLines = chg.new_text ? splitIntoParagraphs(chg.new_text) : [];

    if (oldLines.length > 0 && newLines.length > 0 && (oldLines.length > 1 || newLines.length > 1)) {
      const ops = myersOpcodes(oldLines, newLines);
      const nonEqualOps = ops.filter((op) => op.tag !== 'equal');
      if (nonEqualOps.length > 1) {
        nonEqualOps.forEach((op, subIdx) => {
          const oldChunk = op.i1 < op.i2 ? oldLines.slice(op.i1, op.i2).join('\n') : null;
          const newChunk = op.j1 < op.j2 ? newLines.slice(op.j1, op.j2).join('\n') : null;
          const changeType =
            op.tag === 'replace' ? 'modification' : op.tag === 'delete' ? 'removal' : 'addition';
          expanded.push({
            change_id: `diff_${fallbackIdx++}`,
            change_type: changeType,
            old_text: oldChunk,
            new_text: newChunk,
            explanation: subIdx === 0 ? chg.explanation : null,
            possible_implication: subIdx === 0 ? chg.possible_implication : null,
            uncertainty: subIdx === 0 ? chg.uncertainty : null,
            significance:
              chg.significance && chg.significance !== 'uncertain' ? chg.significance : null,
          });
        });
        continue;
      }
    }

    expanded.push({
      ...chg,
      change_id: chg.change_id || `diff_${fallbackIdx}`,
    });
    fallbackIdx++;
  }

  return expanded;
}
