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

export type Swipe = 'close' | 'next' | 'previous';

/** What a finger's travel over an open poster asked for, if it went far enough or was flicked. */
export function swipeOf({ dx, dy, ms }: { dx: number; dy: number; ms: number }): Swipe | null {
  const sideways = Math.abs(dx) >= Math.abs(dy);
  const distance = sideways ? Math.abs(dx) : dy;
  const meant = distance > 100 || (distance > 30 && distance / Math.max(ms, 1) > 0.4);
  if (!meant) return null;
  if (!sideways) return 'close';
  return dx < 0 ? 'next' : 'previous';
}
