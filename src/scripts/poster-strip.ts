/**
 * About's strip on a touch screen: swiped by the browser, with the animated
 * poster at its centre moving, since there is no pointer to ask for it. With a
 * mouse the strip drifts and `poster-modal.ts` plays what is pointed at.
 */
import { nearestPoster } from '@/lib/poster-swipe';
import { playMoving, stopMoving, touch } from './poster-modal';

/** How long the strip has been still when a swipe is over. Older Safari has no `scrollend` to ask. */
const SETTLED = 120;

export function initPosterStrip(): void {
  const strip = document.querySelector<HTMLElement>('[data-poster-carousel]');
  // The client router can run this against a page it has already wired up.
  if (!strip || strip.dataset.stripWired) return;
  strip.dataset.stripWired = 'true';

  const items = [...strip.querySelectorAll<HTMLElement>('li:not([data-poster-repeat])')];
  let inView = false;

  const playNearest = () => {
    if (!touch.matches) return;
    const from = strip.getBoundingClientRect().left - strip.scrollLeft;
    const centres = items.map((item) => {
      const box = item.getBoundingClientRect();
      return box.left + box.width / 2 - from;
    });
    const nearest = nearestPoster(centres, {
      left: strip.scrollLeft,
      width: strip.clientWidth,
      max: strip.scrollWidth - strip.clientWidth,
    });
    items.forEach((item, index) => {
      const moving = item.querySelector<HTMLImageElement>('[data-poster-moving]');
      if (!moving) return;
      if (inView && index === nearest) playMoving(moving);
      else stopMoving(moving);
    });
  };

  let timer = 0;
  strip.addEventListener(
    'scroll',
    () => {
      clearTimeout(timer);
      timer = window.setTimeout(playNearest, SETTLED);
    },
    { passive: true },
  );

  new IntersectionObserver(
    ([entry]) => {
      inView = entry!.isIntersecting;
      playNearest();
    },
    { threshold: 0.5 },
  ).observe(strip);
}
