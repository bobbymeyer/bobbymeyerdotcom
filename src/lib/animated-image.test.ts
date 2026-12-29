/**
 * Telling an animated poster from a still one, so the carousel's modal can
 * show the animated ones as their own files.
 *
 * The GIFs and WebPs are drawn by sharp, the library the build resizes with.
 * sharp cannot write an animated PNG, so that one is a two-frame file written
 * by Pillow and pasted in.
 *
 * Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { isAnimated } from './animated-image.ts';

/** Two 2×2 frames, red then blue, 200ms each. */
const APNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAAACAAAAAgAAAAAAAAAAAAEABQAA4wibPQAAABVJREFUeJxj/M/A8J+BgYGBCUSAMAAfFwICAkezFAAAABpmY1RMAAAAAQAAAAIAAAACAAAAAAAAAAAAAQAFAAB4e3HpAAAAGWZkQVQAAAACeJxjZGD4/5+BgYGBCUSAMAAdGQICRW6eVwAAAABJRU5ErkJggg==',
  'base64',
);

const frame = (background: string) =>
  sharp({ create: { width: 4, height: 4, channels: 4, background } }).png().toBuffer();

const frames = () => Promise.all(['#f00', '#0f0', '#00f'].map(frame));

test('an animated PNG is animated', () => {
  assert.equal(isAnimated(APNG), true);
});

test('a still PNG is not', async () => {
  assert.equal(isAnimated(await frame('#f00')), false);
});

test('an animated GIF is animated', async () => {
  const gif = await sharp(await frames(), { join: { animated: true } }).gif().toBuffer();
  assert.equal(isAnimated(gif), true);
});

test('a still GIF is not', async () => {
  assert.equal(isAnimated(await sharp(await frame('#f00')).gif().toBuffer()), false);
});

test('an animated WebP is animated', async () => {
  const webp = await sharp(await frames(), { join: { animated: true } }).webp().toBuffer();
  assert.equal(isAnimated(webp), true);
});

test('a still WebP is not', async () => {
  assert.equal(isAnimated(await sharp(await frame('#f00')).webp().toBuffer()), false);
});

test('a JPEG is never animated', async () => {
  assert.equal(isAnimated(await sharp(await frame('#f00')).jpeg().toBuffer()), false);
});
