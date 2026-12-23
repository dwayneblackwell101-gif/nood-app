import assert from 'node:assert/strict';
import test from 'node:test';
import { advancePreview, initialPreview, TIERS, TAPS_TO_OPEN, UPGRADE_CHANCE } from '../utils/mystery-box-preview.ts';

test('the fourth tap opens; preceding hits do not', () => {
  let state = initialPreview();
  for (let i = 1; i <= TAPS_TO_OPEN; i++) {
    state = advancePreview(state, 0.99);
    assert.equal(state.taps, i);
    assert.equal(state.opened, i === TAPS_TO_OPEN);
  }
  assert.equal(state.tierIndex, 0);
  assert.equal(advancePreview(state, 0), state);
});

test('maximum upgrades are bounded and final hit never changes the tier', () => {
  let state = initialPreview();
  for (let i = 0; i < TAPS_TO_OPEN; i++) state = advancePreview(state, 0);
  assert.equal(state.tierIndex, TIERS.length - 1);
  const final = advancePreview({ taps: 3, tierIndex: 1, opened: false }, 0);
  assert.equal(final.tierIndex, 1);
  assert.ok(final.opened);
});

test('upgrade boundary and invalid rolls', () => {
  assert.equal(advancePreview(initialPreview(), UPGRADE_CHANCE - 0.001).tierIndex, 1);
  for (const roll of [UPGRADE_CHANCE, 1, -1, NaN, Infinity]) {
    assert.equal(advancePreview(initialPreview(), roll).tierIndex, 0);
  }
});

test('reset is a new non-redeemable preview', () => {
  assert.deepEqual(initialPreview(), { taps: 0, tierIndex: 0, opened: false });
});
