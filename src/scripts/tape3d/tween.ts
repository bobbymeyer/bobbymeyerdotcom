/**
 * Tweens for the 3D scene. Each one counts itself while it runs, so the render
 * loop knows to keep drawing, and finishes at once when motion is turned down.
 */

export const ease = {
  linear: (t: number) => t,
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t ** 3,
  inOut: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  /** Overshoots and settles, for a lid that swings on a hinge. */
  back: (t: number) => {
    const c = 1.4;
    return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
  },
};

let running = 0;

/** Whether any tween is in flight. */
export const tweening = (): boolean => running > 0;

export const reducedMotion = (): boolean =>
  matchMedia('(prefers-reduced-motion: reduce)').matches;

export function tween(
  duration: number,
  update: (k: number) => void,
  easing: (t: number) => number = ease.inOut,
): Promise<void> {
  if (duration <= 0 || reducedMotion()) {
    update(1);
    return Promise.resolve();
  }
  running += 1;
  const start = performance.now();
  return new Promise((resolve) => {
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      update(easing(t));
      if (t < 1) requestAnimationFrame(step);
      else {
        running -= 1;
        resolve();
      }
    };
    requestAnimationFrame(step);
  });
}

export const wait = (ms: number): Promise<void> =>
  reducedMotion() ? Promise.resolve() : new Promise((r) => setTimeout(r, ms));
