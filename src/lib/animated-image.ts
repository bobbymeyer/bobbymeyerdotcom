import sharp from 'sharp';
import { decodeApng } from './apng.ts';

/**
 * Whether an image file holds more than one frame.
 *
 * Astro resizes images through sharp, which keeps a GIF's or a WebP's frames
 * but reads only the first of an animated PNG's, so an animated poster is
 * resized by `webAnimation` instead. This tells one from a still without
 * decoding anything: each format says so in its first few chunks.
 */
export function isAnimated(bytes: Uint8Array): boolean {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return pngIsAnimated(bytes);
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return webpIsAnimated(bytes);
  if (ascii(bytes, 0, 4) === 'GIF8') return gifIsAnimated(bytes);
  return false;
}

/** How large a web copy may be. Either side may be left out; neither is enlarged. */
export type Fit = { width?: number; height?: number };

/** The quality the web copies are encoded at: 90 keeps a fine grain, 80 smooths it out. */
const QUALITY = 90;

/**
 * An animated image as an animated WebP, resized to `fit`, every frame and
 * its timing kept. GIFs and WebPs sharp reads whole; an animated PNG is
 * decoded frame by frame, and each frame resized before they are joined,
 * since sharp keeps the frames of a join only when nothing else is done to it.
 */
export async function webAnimation(bytes: Uint8Array, fit: Fit): Promise<Buffer> {
  const resize = { ...fit, withoutEnlargement: true };
  if (!(bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG')) {
    return sharp(bytes, { pages: -1 }).resize(resize).webp({ quality: QUALITY }).toBuffer();
  }

  const animation = await decodeApng(bytes);
  const raw = { width: animation.width, height: animation.height, channels: 4 as const };
  const frames = await Promise.all(
    animation.frames.map((frame) =>
      sharp(frame, { raw }).resize(resize).png({ compressionLevel: 0 }).toBuffer(),
    ),
  );
  return sharp(frames, { join: { animated: true } })
    .webp({ quality: QUALITY, delay: animation.delays.map(Math.round), loop: animation.loop })
    .toBuffer();
}

/**
 * The first frame of an animated image as a still WebP, resized to `fit`. An
 * animated PNG's first frame is taken from the decoded animation rather than
 * read by sharp, since sharp reads the still a PNG keeps for viewers that do
 * not animate, which need not be one of the frames.
 */
export async function webStill(bytes: Uint8Array, fit: Fit): Promise<Buffer> {
  const resize = { ...fit, withoutEnlargement: true };
  if (!(bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG')) {
    return sharp(bytes).resize(resize).webp({ quality: QUALITY }).toBuffer();
  }

  const animation = await decodeApng(bytes);
  const raw = { width: animation.width, height: animation.height, channels: 4 as const };
  return sharp(animation.frames[0], { raw }).resize(resize).webp({ quality: QUALITY }).toBuffer();
}

/** An APNG carries an `acTL` chunk, with its frame count, before the first `IDAT`. */
function pngIsAnimated(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 8;
  while (at + 8 <= bytes.length) {
    const length = view.getUint32(at);
    const type = ascii(bytes, at + 4, 4);
    if (type === 'acTL') return at + 12 <= bytes.length && view.getUint32(at + 8) > 1;
    if (type === 'IDAT' || type === 'IEND') return false;
    at += 12 + length;
  }
  return false;
}

/** An animated WebP is an extended one, `VP8X`, with its animation flag set. */
function webpIsAnimated(bytes: Uint8Array): boolean {
  return ascii(bytes, 12, 4) === 'VP8X' && bytes.length > 20 && (bytes[20]! & 0x02) !== 0;
}

/** A GIF is animated when it has a second image descriptor: block by block to the next. */
function gifIsAnimated(bytes: Uint8Array): boolean {
  let at = 13;
  const flags = bytes[10] ?? 0;
  if (flags & 0x80) at += 3 * (1 << ((flags & 0x07) + 1));

  /** Steps over a run of data sub-blocks, each prefixed by its length. */
  const skipSubBlocks = () => {
    while (at < bytes.length && bytes[at] !== 0) at += bytes[at]! + 1;
    at += 1;
  };

  let images = 0;
  while (at < bytes.length) {
    const block = bytes[at];
    if (block === 0x2c) {
      if (++images > 1) return true;
      const local = bytes[at + 9] ?? 0;
      at += 10;
      if (local & 0x80) at += 3 * (1 << ((local & 0x07) + 1));
      at += 1; // LZW minimum code size
      skipSubBlocks();
    } else if (block === 0x21) {
      at += 2;
      skipSubBlocks();
    } else {
      return false;
    }
  }
  return false;
}

function startsWith(bytes: Uint8Array, prefix: number[]): boolean {
  return prefix.every((byte, index) => bytes[index] === byte);
}

function ascii(bytes: Uint8Array, at: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + length));
}
