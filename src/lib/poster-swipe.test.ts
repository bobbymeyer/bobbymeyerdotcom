/** What a swipe on the posters means. Run with `npm test`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDismissal, nearestPoster } from './poster-swipe.ts';

const centres = [100, 300, 500, 700];

test('the poster nearest the centre of the strip is the one looked at', () => {
  assert.equal(nearestPoster(centres, { left: 110, width: 400, max: 420 }), 1);
  assert.equal(nearestPoster(centres, { left: 290, width: 400, max: 420 }), 2);
});

test('the end posters have their turn though they never reach the centre', () => {
  assert.equal(nearestPoster(centres, { left: 0, width: 400, max: 420 }), 0);
  assert.equal(nearestPoster(centres, { left: 419.5, width: 400, max: 420 }), 3);
});

test('a bounce past either end is still that end', () => {
  assert.equal(nearestPoster(centres, { left: -60, width: 400, max: 420 }), 0);
  assert.equal(nearestPoster(centres, { left: 480, width: 400, max: 420 }), 3);
});

test('a strip that does not scroll looks at its centre', () => {
  assert.equal(nearestPoster([100, 300], { left: 0, width: 700, max: 0 }), 1);
});

test('a long pull down or a quick flick down closes', () => {
  assert.equal(isDismissal({ dx: 5, dy: 130, ms: 900 }), true);
  assert.equal(isDismissal({ dx: 5, dy: 50, ms: 80 }), true);
});

test('a short slow pull, a sideways swipe and a swipe up do not', () => {
  assert.equal(isDismissal({ dx: 0, dy: 50, ms: 600 }), false);
  assert.equal(isDismissal({ dx: 200, dy: 130, ms: 300 }), false);
  assert.equal(isDismissal({ dx: 0, dy: -200, ms: 100 }), false);
  assert.equal(isDismissal({ dx: 0, dy: 8, ms: 5 }), false);
});
