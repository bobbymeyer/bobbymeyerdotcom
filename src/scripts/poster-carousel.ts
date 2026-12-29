/**
 * Opening a poster from the strip full size.
 *
 * Every poster button carries its colour as `--poster-color`; the one dialog
 * takes it over, so there is a single modal on the page however many posters
 * the strip holds. While the dialog is open the strip stops drifting — the
 * poster you clicked should still be where you left it when you come back.
 */

export function initPosterCarousel(): void {
  const carousel = document.querySelector<HTMLElement>('[data-poster-carousel]');
  const dialog = carousel?.querySelector<HTMLDialogElement>('[data-poster-modal]');
  const full = dialog?.querySelector<HTMLElement>('[data-poster-full]');
  if (!carousel || !dialog || !full) return;

  // The client router can run this against a page it has already wired up.
  if (carousel.dataset.wired) return;
  carousel.dataset.wired = 'true';

  for (const button of carousel.querySelectorAll<HTMLButtonElement>('[data-poster-open]')) {
    button.addEventListener('click', () => {
      full.style.setProperty('--poster-color', button.style.getPropertyValue('--poster-color'));
      carousel.dataset.open = 'true';
      dialog.showModal();
    });
  }

  dialog.querySelector('[data-poster-close]')?.addEventListener('click', () => dialog.close());

  // A click that lands on the dialog itself and not on anything in it is a
  // click on the backdrop, which closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  dialog.addEventListener('close', () => {
    delete carousel.dataset.open;
  });
}
