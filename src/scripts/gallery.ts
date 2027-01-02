/**
 * The gallery's masonry, and its posters let in a page at a time.
 *
 * Each poster goes into whichever column is shortest, in order, so the
 * newest are at the top and the page reads across before it reads down. Its
 * height is worked out from the ratio it carries (`--poster-w`, `--poster-h`)
 * and the column's width, not measured, so a poster whose image has not
 * arrived yet already takes its room. The grid runs on one-pixel rows and
 * each poster spans its height in them, gap included; CSS grid has no
 * masonry of its own that browsers agree on yet.
 *
 * Every poster is in the page. All but the first `PAGE` are hidden, and
 * another page's worth is let in as the foot of the grid comes within
 * `NEAR` of the window, so a long gallery does not lay out, or fetch, what
 * nobody has scrolled to. Each page fades up as it arrives, a poster at a
 * time, so a reader sees that more came rather than finding it there.
 */

/** How many posters are let in at a time: three rows of four. */
const PAGE = 12;

/** How close the foot of the grid comes before the next page is let in. */
const NEAR = '200px';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** Up from a hair below, one poster after another. */
function arrive(items: HTMLElement[]): void {
  if (reducedMotion.matches) return;
  items.forEach((item, index) => {
    item.animate(
      [{ opacity: 0, translate: '0 0.5rem' }, { opacity: 1, translate: '0 0' }],
      { duration: 400, delay: index * 40, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)', fill: 'backwards' },
    );
  });
}

let teardown: (() => void) | null = null;

export function initGallery(): void {
  const grid = document.querySelector<HTMLElement>('[data-gallery]');
  const more = document.querySelector<HTMLElement>('[data-gallery-more]');
  if (!grid || !more) return;

  // The client router can run this against a page it has already wired up.
  if (grid.dataset.wired) return;
  grid.dataset.wired = 'true';

  const items = [...grid.querySelectorAll<HTMLElement>('[data-gallery-item]')];
  let shown = Math.min(PAGE, items.length);
  items.forEach((item, index) => {
    item.hidden = index >= shown;
  });

  const ratio = (item: HTMLElement) => {
    const style = getComputedStyle(item);
    return Number(style.getPropertyValue('--poster-h')) / Number(style.getPropertyValue('--poster-w'));
  };
  const ratios = new Map(items.map((item) => [item, ratio(item)]));

  const layout = () => {
    const style = getComputedStyle(grid);
    const tracks = style.gridTemplateColumns.split(' ');
    const column = parseFloat(tracks[0]!);
    const gap = parseFloat(style.columnGap) || 0;
    const heights = tracks.map(() => 0);

    for (const item of items.slice(0, shown)) {
      const shortest = heights.indexOf(Math.min(...heights));
      const span = Math.round(column * ratios.get(item)! + gap);
      item.style.gridColumn = String(shortest + 1);
      item.style.gridRow = `${heights[shortest]! + 1} / span ${span}`;
      heights[shortest]! += span;
    }
  };

  grid.dataset.masonry = '';
  layout();

  let frame = 0;
  const resized = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(layout);
  });
  resized.observe(grid);

  // Let in another page while the foot is near. Observing afresh after each
  // one has the observer report again at once, so a window tall enough to
  // take two pages gets both, and the first screen is never left part full.
  const nearing = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting || shown >= items.length) return;
      const next = Math.min(shown + PAGE, items.length);
      const arriving = items.slice(shown, next);
      for (const item of arriving) item.hidden = false;
      shown = next;
      layout();
      arrive(arriving);
      if (shown >= items.length) {
        nearing.disconnect();
        return;
      }
      nearing.unobserve(more);
      nearing.observe(more);
    },
    { rootMargin: `0px 0px ${NEAR} 0px` },
  );
  if (shown < items.length) nearing.observe(more);

  teardown?.();
  teardown = () => {
    resized.disconnect();
    nearing.disconnect();
    cancelAnimationFrame(frame);
  };
}

document.addEventListener('astro:before-swap', () => {
  teardown?.();
  teardown = null;
});
