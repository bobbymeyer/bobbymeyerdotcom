/**
 * The posters on about's strip and in the gallery: whatever images are in
 * `src/assets/carousel-images`, in filename order.
 *
 * Shared by the strip and the gallery, which show them, and by `/posters/`,
 * which draws the web copies of the animated ones — so none of them can
 * disagree about which posters move.
 */
import type { ImageMetadata } from 'astro';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { isAnimated, type Fit } from './animated-image.ts';
import { posterCaption, type PosterCaption } from './poster-caption.ts';

export type PosterFile = {
  /** Where it lives, from the project root. */
  path: string;
  /** Its title, for the image's alt text: `2026-01-02-bus-stops_02.png` → `bus stops 02`. */
  name: string;
  /** The filename without its extension, for the web copies' addresses. */
  slug: string;
  /** Its date and title, read off the filename, for the modal's caption. */
  caption: PosterCaption;
  image: ImageMetadata;
  animated: boolean;
  /** A fingerprint of the file, for the web copies' addresses. */
  hash: string;
};

/** The modal's copy: as wide as a large screen will show it, and no wider. */
export const FULL_WIDTH = 2000;

/** The strip's: twice the 200px the posters stand at most, for sharpness. */
export const THUMB_HEIGHT = 400;

/**
 * The gallery's: twice the widest its columns run, about 400px just short of
 * 1200, where it goes from three columns to four.
 */
export const TILE_WIDTH = 800;

/**
 * The web copies an animated poster gets, by the suffix on their address.
 * On the strip it is held still, since the strip is already drifting and a
 * row of posters each changing on its own beat as well is too much going on;
 * it moves in the modal, and on the strip only while it is pointed at. The
 * gallery's pair is the same, at the gallery's size.
 */
export const ANIMATED_SIZES = {
  full: { fit: { width: FULL_WIDTH }, moving: true },
  thumb: { fit: { height: THUMB_HEIGHT }, moving: false },
  hover: { fit: { height: THUMB_HEIGHT }, moving: true },
  tile: { fit: { width: TILE_WIDTH }, moving: false },
  'tile-hover': { fit: { width: TILE_WIDTH }, moving: true },
} satisfies Record<string, { fit: Fit; moving: boolean }>;

export type AnimatedSize = keyof typeof ANIMATED_SIZES;

/**
 * The name an animated poster's web copy is served under, without its
 * extension. It carries a fingerprint of the file and of how the copy is
 * drawn, because the copies are served to be cached for a year: when either
 * changes the address does too, rather than a browser holding on to the old
 * picture — as it did when the strip's copies stopped moving.
 */
export function animatedName(poster: PosterFile, size: AnimatedSize): string {
  const recipe = createHash('sha256')
    .update(poster.hash)
    .update(JSON.stringify(ANIMATED_SIZES[size]))
    .digest('hex')
    .slice(0, 8);
  return `${poster.slug}-${size}.${recipe}`;
}

/** Where an animated poster's web copy is served. */
export const animatedSrc = (poster: PosterFile, size: AnimatedSize) =>
  `/posters/${animatedName(poster, size)}.webp`;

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
        const bytes = await readFile(join(process.cwd(), path));
        const caption = posterCaption(slug);
        return {
          path,
          name: caption.title,
          slug,
          caption,
          image: files[path]!.default,
          animated: isAnimated(bytes),
          hash: createHash('sha256').update(bytes).digest('hex'),
        };
      }),
  );
}
