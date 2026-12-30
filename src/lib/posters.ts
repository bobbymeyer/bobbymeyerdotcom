/**
 * The posters on about's strip: whatever images are in
 * `src/assets/carousel-images`, in filename order.
 *
 * Shared by the strip, which shows them, and by `/posters/`, which draws the
 * web copies of the animated ones — so the two cannot disagree about which
 * posters move.
 */
import type { ImageMetadata } from 'astro';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { isAnimated, type Fit } from './animated-image.ts';

export type PosterFile = {
  /** Where it lives, from the project root. */
  path: string;
  /** The filename as words, for the button's label: `bus-stops_02.png` → `bus stops 02`. */
  name: string;
  /** The filename without its extension, for the web copies' addresses. */
  slug: string;
  image: ImageMetadata;
  animated: boolean;
};

/** The modal's copy: as wide as a large screen will show it, and no wider. */
export const FULL_WIDTH = 2000;

/** The strip's: twice the 200px the posters stand at most, for sharpness. */
export const THUMB_HEIGHT = 400;

/**
 * The web copies an animated poster gets, by the suffix on their address.
 * On the strip it is held still, since the strip is already drifting and a
 * row of posters each changing on its own beat as well is too much going on;
 * it moves in the modal, and on the strip only while it is pointed at.
 */
export const ANIMATED_SIZES = {
  full: { fit: { width: FULL_WIDTH }, moving: true },
  thumb: { fit: { height: THUMB_HEIGHT }, moving: false },
  hover: { fit: { height: THUMB_HEIGHT }, moving: true },
} satisfies Record<string, { fit: Fit; moving: boolean }>;

export type AnimatedSize = keyof typeof ANIMATED_SIZES;

/** Where an animated poster's web copy is served. */
export const animatedSrc = (poster: PosterFile, size: AnimatedSize) =>
  `/posters/${poster.slug}-${size}.webp`;

const files = import.meta.glob<{ default: ImageMetadata }>(
  '/src/assets/carousel-images/*.{png,jpg,jpeg,webp,avif,gif,svg}',
  { eager: true },
);

export const readPoster = (poster: PosterFile) => readFile(join(process.cwd(), poster.path));

export async function posterFiles(): Promise<PosterFile[]> {
  return Promise.all(
    Object.keys(files)
      .sort()
      .map(async (path) => {
        const slug = path.split('/').pop()!.replace(/\.[^.]+$/, '');
        return {
          path,
          name: slug.replace(/[-_]+/g, ' ').trim(),
          slug,
          image: files[path]!.default,
          animated: isAnimated(await readFile(join(process.cwd(), path))),
        };
      }),
  );
}
