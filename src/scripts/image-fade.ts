/**
 * An image in a note or a README fades up once it has arrived, instead of
 * being painted in a band at a time as it downloads.
 *
 * Only an image still loading is held back: one the browser already has is
 * left alone, since fading in something that was there all along is a delay
 * and nothing else. A failed image is let go too, so a broken one is not
 * hidden forever. Without this everything is simply shown as it comes.
 */

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function initImageFade(): void {
  if (reducedMotion.matches) return;

  for (const image of document.querySelectorAll<HTMLImageElement>('.post-article img')) {
    if (image.complete || image.dataset.fadeWired) continue;
    image.dataset.fadeWired = 'true';
    image.dataset.loading = '';
    const arrived = () => delete image.dataset.loading;
    image.addEventListener('load', arrived, { once: true });
    image.addEventListener('error', arrived, { once: true });
  }
}
