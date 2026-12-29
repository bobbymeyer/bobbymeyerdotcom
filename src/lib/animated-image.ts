/**
 * Whether an image file holds more than one frame.
 *
 * The carousel's modal shows a resized copy of each poster, and the resize
 * runs through sharp, which keeps a GIF's or a WebP's frames but reads only
 * the first of an animated PNG's. An animated poster is shown as its own file
 * instead, so this has to tell one from a still without decoding anything:
 * each format says so in its first few chunks.
 */
export function isAnimated(bytes: Uint8Array): boolean {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return pngIsAnimated(bytes);
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return webpIsAnimated(bytes);
  if (ascii(bytes, 0, 4) === 'GIF8') return gifIsAnimated(bytes);
  return false;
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
