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
import { isAnimated, webAnimation, webStill } from './animated-image.ts';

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

test('a web copy of an animated PNG keeps its frames and their timing', async () => {
  const meta = await sharp(await webAnimation(APNG, { width: 1 })).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.pages, 2);
  assert.deepEqual(meta.delay, [200, 200]);
  assert.equal(meta.width, 1);
});

test('a web copy of an animated PNG has each frame it was drawn with', async () => {
  const copy = await sharp(await webAnimation(APNG, {}), { pages: -1 }).ensureAlpha().raw().toBuffer();
  // The two 2×2 frames stacked: red, then blue. Lossy, so near rather than exact.
  const [red, blue] = [copy.subarray(0, 4), copy.subarray(16, 20)];
  assert.ok(red[0]! > 200 && red[2]! < 60, `first frame is red, got ${[...red]}`);
  assert.ok(blue[2]! > 200 && blue[0]! < 60, `second frame is blue, got ${[...blue]}`);
});

test('a web copy of an animated GIF keeps its frames, and is not enlarged', async () => {
  const gif = await sharp(await frames(), { join: { animated: true } }).gif({ delay: [100, 200, 300] }).toBuffer();
  const meta = await sharp(await webAnimation(gif, { width: 100 })).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.pages, 3);
  assert.deepEqual(meta.delay, [100, 200, 300]);
  assert.equal(meta.width, 4);
});

test('a still of an animated PNG is its first frame, and only that', async () => {
  const still = await webStill(APNG, {});
  const meta = await sharp(still).metadata();
  assert.equal(meta.pages, undefined);
  const [r, , b] = await sharp(still).ensureAlpha().raw().toBuffer();
  assert.ok(r! > 200 && b! < 60, `the still is red, got ${[r, b]}`);
});

test('a still of an animated GIF is a single frame', async () => {
  const gif = await sharp(await frames(), { join: { animated: true } }).gif().toBuffer();
  assert.equal((await sharp(await webStill(gif, { height: 2 })).metadata()).pages, undefined);
});
