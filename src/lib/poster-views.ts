/**
 * The posters as the pages show them: each file's size and caption, and the
 * web copies a page points at, worked out once for the strip and the gallery
 * alike.
 *
 * A still poster is sized by Astro — its modal copy here, its strip and
 * gallery copies where they are drawn, by `<Image>`. An animated one is sized
 * by `/posters/`, which keeps its frames where Astro would keep only the
 * first, so all of its copies are addresses from there.
 */
import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';
import type { PosterCaption } from './poster-caption.ts';
import { FULL_WIDTH, animatedSrc, posterFiles } from './posters.ts';

export type PosterView = {
  name: string;
  width: number;
  height: number;
  /** A placeholder's colour, where there is no file. */
  color?: string;
  image?: ImageMetadata;
  /** An animated poster's strip copy, its first frame, drawn by `/posters/` rather than by Astro. */
  thumb?: string;
  /** The same, moving, for while it is pointed at. */
  hover?: string;
  /** An animated poster's gallery copy, its first frame. */
  tile?: string;
  /** The same, moving. */
  tileHover?: string;
  full?: string;
  /** Printed under it in the modal: its date on the left, its title on the right. */
  caption?: PosterCaption;
};

/** Every poster, in filename order — which, for dated files, is oldest first. */
export async function posterViews(): Promise<PosterView[]> {
  return Promise.all(
    (await posterFiles()).map(async (poster) => {
      const { image } = poster;
      const sizes = poster.animated
        ? {
            thumb: animatedSrc(poster, 'thumb'),
            hover: animatedSrc(poster, 'hover'),
            tile: animatedSrc(poster, 'tile'),
            tileHover: animatedSrc(poster, 'tile-hover'),
            full: animatedSrc(poster, 'full'),
          }
        : { full: (await getImage({ src: image, width: Math.min(FULL_WIDTH, image.width) })).src };
      return {
        name: poster.name,
        width: image.width,
        height: image.height,
        image,
        caption: poster.caption,
        ...sizes,
      };
    }),
  );
}
