/** What a swipe on the posters means, kept apart from the page so it can be tested. */

type Scroll = { left: number; width: number; max: number };

/**
 * Which poster the strip is showing: the one nearest its centre. The end
 * posters stop short of the centre, so a strip at either end counts as showing
 * that end's.
 */
export function nearestPoster(centres: number[], { left, width, max }: Scroll): number {
  if (max > 1 && left <= 1) return 0;
  if (max > 1 && left >= max - 1) return centres.length - 1;

  const centre = left + width / 2;
  const distances = centres.map((at) => Math.abs(at - centre));
  return distances.indexOf(Math.min(...distances));
}

/** Whether a finger's travel was a swipe down to close: pulled far, or flicked. */
export function isDismissal({ dx, dy, ms }: { dx: number; dy: number; ms: number }): boolean {
  if (dy <= Math.abs(dx)) return false;
  return dy > 100 || (dy > 30 && dy / Math.max(ms, 1) > 0.4);
}
