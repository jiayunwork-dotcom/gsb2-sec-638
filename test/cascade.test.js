import { changesOnLine, labelElements } from '../scripts/cascade.js';
import test from 'node:test';
import assert from 'node:assert/strict';

// A full min-width/max-width cascade with !important, chained classes,
// repeated properties and overlapping media ranges.
const tricky = `<script>
  export let x;
</script>
<div class="label hero"><span class="label">a</span></div>
<style>
  .label { font-size: 16px; font-weight: 400; }
  .label.hero { font-size: 18px !important; font-weight: 700; }
  @media (min-width: 600px) {
    .hero { font-size: 20px; font-weight: 800; }
    .label { font-weight: 500; }
  }
  @media (max-width: 900px) {
    .hero { font-size: 22px; }
  }
  @media (min-width: 600px) and (max-width: 900px) {
    .label.hero { font-weight: 900; }
  }
</style>`;

test('label elements are found through chained static classes', () => {
  const elements = labelElements(tricky);
  assert.deepEqual(elements.map(e => e.tag), ['div', 'span']);
});

test('removing the base rule affects the plain label element only', () => {
  // Line 6: `.label { font-size: 16px; font-weight: 400; }`
  // The div has an extra class, so the single-class .label rule never matched
  // it; only the span loses these declarations.
  const out = changesOnLine(tricky, 6);
  assert.deepEqual(out.fontSizeChanges, [
    { from: 320, to: 1920, before: { value: '16px', unit: 'px', line: 6, column: 12 }, after: null }
  ]);
  // At 600+ the span's weight comes from the media .label rule (500), so
  // removing 400 only changes widths below 600.
  assert.deepEqual(out.fontWeightChanges, [
    { from: 320, to: 599, before: { value: '400', unit: null, line: 6, column: 29 }, after: null }
  ]);
});

test('chained-class declaration removal leaves lower-specificity values', () => {
  // Line 7: `.label.hero { font-size: 18px !important; font-weight: 700; }`
  const out = changesOnLine(tricky, 7);
  // Hero font-size without the important rule:
  // 320-900: 22px (max-width 900 .hero); 901-1920: 20px (min-width 600).
  // The 16px single-class rule never matches the two-class div, and below
  // 600 the 22px max-width rule already applies.
  assert.deepEqual(out.fontSizeChanges, [
    { from: 320, to: 900, before: { value: '18px', unit: 'px', line: 7, column: 17 }, after: { value: '22px', unit: 'px', line: 13, column: 13 } },
    { from: 901, to: 1920, before: { value: '18px', unit: 'px', line: 7, column: 17 }, after: { value: '20px', unit: 'px', line: 9, column: 13 } }
  ]);
  // Hero weight without 700: 320-599 -> 400 (the plain .label rule does match
  // the span, and with .label.hero gone nothing else matches the div... see
  // below); 600-900 -> 900 stays, so no entry (same value before and after);
  // 901-1920 -> 500 from the media .label rule.
  assert.deepEqual(out.fontWeightChanges, [
    { from: 320, to: 599, before: { value: '700', unit: null, line: 7, column: 45 }, after: { value: '400', unit: null, line: 6, column: 29 } },
    { from: 901, to: 1920, before: { value: '700', unit: null, line: 7, column: 45 }, after: { value: '500', unit: null, line: 10, column: 14 } }
  ]);
});

test('same property twice on one line removes both and keeps segments merged', () => {
  // Base rule first, media override later so the media rule actually wins
  // inside its range (equal specificity -> source order).
  const text = `<h1 class="label">x</h1>
<style>
  .label { font-size: 1rem; font-weight: 400; }
  @media (min-width: 500px) {
    .label { font-size: 10px; font-size: 2rem; font-weight: 600; font-weight: 700; }
  }
</style>`;
  const out = changesOnLine(text, 5);
  // Only the later duplicate on line 5 was effective; both are removed, so
  // the base rule shows through as one continuous segment.
  assert.deepEqual(out.fontSizeChanges, [
    { from: 500, to: 1920, before: { value: '2rem', unit: 'rem', line: 5, column: 31 }, after: { value: '1rem', unit: 'rem', line: 3, column: 12 } }
  ]);
  assert.deepEqual(out.fontWeightChanges, [
    { from: 500, to: 1920, before: { value: '700', unit: null, line: 5, column: 66 }, after: { value: '400', unit: null, line: 3, column: 29 } }
  ]);
});

test('no label elements means no changes', () => {
  const text = `<main><h1 class="title">x</h1></main>
<style>
  .title { font-size: 20px; font-weight: 600; }
</style>`;
  const out = changesOnLine(text, 3);
  assert.deepEqual(out.fontSizeChanges, []);
  assert.deepEqual(out.fontWeightChanges, []);
});

test('line with no typed declarations changes nothing', () => {
  const text = `<h1 class="label">x</h1>
<style>
  .label { color: red; }
</style>`;
  const out = changesOnLine(text, 3);
  assert.deepEqual(out.fontSizeChanges, []);
  assert.deepEqual(out.fontWeightChanges, []);
});
