/**
 * The frames of an animated PNG, as whole RGBA pictures.
 *
 * sharp reads only the first frame of an APNG, and nothing else in the build
 * reads it at all. An APNG is a PNG with each further frame stored as a
 * fragment: a rectangle of the canvas, compressed exactly as a PNG's image
 * data is, and a note of how it lands on what came before. So each fragment is
 * wrapped up as a PNG of its own for sharp to decode, and the canvas is
 * composited here, frame by frame, the way the format describes.
 */
import { crc32 } from 'node:zlib';
import sharp from 'sharp';

export type Animation = {
  width: number;
  height: number;
  /** Every frame as the whole canvas, 4 bytes a pixel, unpremultiplied. */
  frames: Buffer[];
  /** How long each frame is shown, in milliseconds. */
  delays: number[];
  /** How many times it plays; 0 is forever. */
  loop: number;
};

type Chunk = { type: string; data: Buffer };

type Fragment = {
  width: number;
  height: number;
  x: number;
  y: number;
  delay: number;
  /** After it is shown: 0 leaves it, 1 clears its rectangle, 2 puts back what was under it. */
  dispose: number;
  /** 0 replaces what is under it, 1 is drawn over it. */
  blend: number;
  data: Buffer[];
};

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The chunks a fragment's pixels need to be read: its palette and its transparency. */
const SHARED = new Set(['PLTE', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT']);

export async function decodeApng(bytes: Uint8Array): Promise<Animation> {
  const chunks = readChunks(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  const header = chunks.find((chunk) => chunk.type === 'IHDR')!.data;
  const control = chunks.find((chunk) => chunk.type === 'acTL')!.data;
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const shared = chunks.filter((chunk) => SHARED.has(chunk.type));

  // Each fcTL opens a fragment; the IDAT or fdAT chunks after it are its
  // pixels. An IDAT with no fcTL before it is the still shown by viewers that
  // do not animate, and is not one of the frames.
  const fragments: Fragment[] = [];
  for (const chunk of chunks) {
    if (chunk.type === 'fcTL') {
      const d = chunk.data;
      const den = d.readUInt16BE(22) || 100;
      fragments.push({
        width: d.readUInt32BE(4),
        height: d.readUInt32BE(8),
        x: d.readUInt32BE(12),
        y: d.readUInt32BE(16),
        delay: (d.readUInt16BE(20) / den) * 1000,
        dispose: d[24]!,
        blend: d[25]!,
        data: [],
      });
    } else if (chunk.type === 'IDAT') {
      fragments.at(-1)?.data.push(chunk.data);
    } else if (chunk.type === 'fdAT') {
      fragments.at(-1)!.data.push(chunk.data.subarray(4));
    }
  }

  const canvas = Buffer.alloc(width * height * 4);
  const frames: Buffer[] = [];
  for (const [index, fragment] of fragments.entries()) {
    const pixels = await decodeFragment(header, shared, fragment);
    // The first frame's "put back" means clear, since nothing was under it.
    const dispose = index === 0 && fragment.dispose === 2 ? 1 : fragment.dispose;
    const before = dispose === 2 ? Buffer.from(canvas) : undefined;

    draw(canvas, width, fragment, pixels);
    frames.push(Buffer.from(canvas));

    if (dispose === 1) clear(canvas, width, fragment);
    if (before) before.copy(canvas);
  }

  return { width, height, frames, delays: fragments.map((f) => f.delay), loop: control.readUInt32BE(4) };
}

function readChunks(bytes: Buffer): Chunk[] {
  const chunks: Chunk[] = [];
  let at = 8;
  while (at + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    chunks.push({ type, data: bytes.subarray(at + 8, at + 8 + length) });
    if (type === 'IEND') break;
    at += 12 + length;
  }
  return chunks;
}

function writeChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A fragment as a PNG of its own, the size of its rectangle, decoded to RGBA. */
async function decodeFragment(header: Buffer, shared: Chunk[], fragment: Fragment): Promise<Buffer> {
  const ihdr = Buffer.from(header);
  ihdr.writeUInt32BE(fragment.width, 0);
  ihdr.writeUInt32BE(fragment.height, 4);
  const png = Buffer.concat([
    SIGNATURE,
    writeChunk('IHDR', ihdr),
    ...shared.map((chunk) => writeChunk(chunk.type, chunk.data)),
    writeChunk('IDAT', Buffer.concat(fragment.data)),
    writeChunk('IEND', Buffer.alloc(0)),
  ]);
  return sharp(png).ensureAlpha().raw().toBuffer();
}

/** Lays a fragment's pixels on the canvas, replacing or over, as it asks. */
function draw(canvas: Buffer, width: number, fragment: Fragment, pixels: Buffer): void {
  for (let row = 0; row < fragment.height; row++) {
    for (let col = 0; col < fragment.width; col++) {
      const from = (row * fragment.width + col) * 4;
      const to = ((fragment.y + row) * width + fragment.x + col) * 4;
      const alpha = pixels[from + 3]! / 255;
      if (fragment.blend === 0 || alpha === 1) {
        pixels.copy(canvas, to, from, from + 4);
        continue;
      }
      if (alpha === 0) continue;
      const under = canvas[to + 3]! / 255;
      const out = alpha + under * (1 - alpha);
      for (let channel = 0; channel < 3; channel++) {
        canvas[to + channel] = Math.round(
          (pixels[from + channel]! * alpha + canvas[to + channel]! * under * (1 - alpha)) / out,
        );
      }
      canvas[to + 3] = Math.round(out * 255);
    }
  }
}

function clear(canvas: Buffer, width: number, fragment: Fragment): void {
  for (let row = 0; row < fragment.height; row++) {
    const start = ((fragment.y + row) * width + fragment.x) * 4;
    canvas.fill(0, start, start + fragment.width * 4);
  }
}
