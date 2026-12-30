/**
 * `/posters/<file>-full.webp` and `/posters/<file>-thumb.webp` — the web
 * copies of an animated poster on about's strip, the one for the modal and
 * the one for the strip.
 *
 * Astro sizes the still posters itself. It would size the animated ones too,
 * but it reads only the first frame of an animated PNG, and a poster that
 * moves should go on moving at a size a page can carry: an eight-frame PNG
 * straight out of a design tool can weigh 17MB. So these are drawn here, at
 * build time, like the social cards.
 */
import type { APIRoute } from 'astro';
import { webAnimation } from '@/lib/animated-image';
import { ANIMATED_SIZES, posterFiles, readPoster, type AnimatedSize, type PosterFile } from '@/lib/posters';

export async function getStaticPaths() {
  const posters = (await posterFiles()).filter((poster) => poster.animated);
  return posters.flatMap((poster) =>
    (Object.keys(ANIMATED_SIZES) as AnimatedSize[]).map((size) => ({
      params: { file: `${poster.slug}-${size}` },
      props: { poster, size },
    })),
  );
}

export const GET: APIRoute = async ({ props }) => {
  const { poster, size } = props as { poster: PosterFile; size: AnimatedSize };
  const webp = await webAnimation(await readPoster(poster), ANIMATED_SIZES[size]);

  return new Response(new Uint8Array(webp), {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
};
