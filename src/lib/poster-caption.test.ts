/**
 * What the modal prints under a poster, read off its filename:
 * `2026-12-29-form-and-interval.png` is dated 2026.12.29 and called
 * form and interval.
 *
 * Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { posterCaption } from './poster-caption.ts';

test('a dated filename gives its date and its name, downcased', () => {
  assert.deepEqual(posterCaption('2026-12-29-form-and-interval'), {
    date: '2026-12-29',
    dateLabel: '2026.12.29',
    title: 'form and interval',
  });
});

test('underscores and runs of separators are spaces', () => {
  assert.equal(posterCaption('2026-01-02-Bus-Stops__02').title, 'bus stops 02');
});

test('a filename without a date is all name', () => {
  assert.deepEqual(posterCaption('small-world'), { title: 'small world' });
});

test('a date that is not a real day is part of the name', () => {
  assert.deepEqual(posterCaption('2026-13-40-odd'), { title: '2026 13 40 odd' });
});
