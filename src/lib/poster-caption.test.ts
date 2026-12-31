/**
 * What the modal prints under a poster, read off its filename:
 * `2026-12-29-form-and-interval.png` is dated 29 December 2026 and called
 * Form And Interval.
 *
 * Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { posterCaption } from './poster-caption.ts';

test('a dated filename gives its date and its name, titleized', () => {
  assert.deepEqual(posterCaption('2026-12-29-form-and-interval'), {
    date: '2026-12-29',
    dateLabel: 'December 29, 2026',
    title: 'Form And Interval',
  });
});

test('underscores and runs of separators are spaces', () => {
  assert.equal(posterCaption('2026-01-02-bus-stops__02').title, 'Bus Stops 02');
});

test('the date is the day written, whatever the time zone', () => {
  assert.equal(posterCaption('2026-01-01-new-year').dateLabel, 'January 1, 2026');
});

test('a filename without a date is all name', () => {
  assert.deepEqual(posterCaption('small-world'), { title: 'Small World' });
});

test('a date that is not a real day is part of the name', () => {
  assert.deepEqual(posterCaption('2026-13-40-odd'), { title: '2026 13 40 Odd' });
});
