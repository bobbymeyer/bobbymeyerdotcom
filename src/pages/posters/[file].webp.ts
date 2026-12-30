/**
 * `/posters/<file>-full.<hash>.webp`, `-thumb.…` and `-hover.…` — the web
 * copies of an animated poster on about's strip: the modal's, which moves;
 * the strip's, its first frame held still; and the strip's while it is
 * pointed at, which moves.
 *
 * Astro sizes the still posters itself. It would size the animated ones too,
 * but it reads only the first frame of an animated PNG, and a poster that
 * moves should go on moving at a size a page can carry: an eight-frame PNG
 * straight out of a design tool can weigh 17MB. So these are drawn here, at
 * build time, like the social cards.
 */
import type { APIRoute } from 'astro';
import { webAnimation, webStill } from '@/lib/animated-image';
import { ANIMATED_SIZES, animatedName, posterFiles, readPoster, type AnimatedSize, type PosterFile } from '@/lib/posters';

export async function getStaticPaths() {
  const posters = (await posterFiles()).filter((poster) => poster.animated);
  return posters.flatMap((poster) =>
    (Object.keys(ANIMATED_SIZES) as AnimatedSize[]).map((size) => ({
      params: { file: animatedName(poster, size) },
      props: { poster, size },
    })),
  );
}

export const GET: APIRoute = async ({ props }) => {
  const { poster, size } = props as { poster: PosterFile; size: AnimatedSize };
  const { fit, moving } = ANIMATED_SIZES[size];
  const bytes = await readPoster(poster);
  const webp = moving ? await webAnimation(bytes, fit) : await webStill(bytes, fit);

  return new Response(new Uint8Array(webp), {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
};
