/**
 * The strike through an archived project's name on the index, drawn across
 * it the first time it comes into view.
 *
 * The line is in the stylesheet from the start, so without this it is simply
 * there. This lifts it off every archived name at once — below the fold, as
 * they mostly are, nobody sees it go — and gives it back as each name comes
 * fully into view, which the stylesheet's transition turns into a line drawn
 * from the left. Once per name per visit.
 */

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function initArchivedStrike(): void {
  const grid = document.querySelector<HTMLElement>('[data-project-grid]');
  if (!grid || reducedMotion.matches || !('IntersectionObserver' in window)) return;

  // The client router can run this against a page it has already wired up.
  if (grid.dataset.strikeWired) return;
  grid.dataset.strikeWired = 'true';

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.removeAttribute('data-unstruck');
        observer.unobserve(entry.target);
      }
    },
    // All of the name on the screen, and a little way up from its foot, so
    // the line is drawn where it can be watched rather than at the edge.
    { threshold: 1, rootMargin: '0px 0px -10% 0px' },
  );

  for (const name of grid.querySelectorAll<HTMLElement>('.home-item[data-archived] .home-item-name')) {
    name.setAttribute('data-unstruck', '');
    observer.observe(name);
  }

  document.addEventListener('astro:before-swap', () => observer.disconnect(), { once: true });
}
