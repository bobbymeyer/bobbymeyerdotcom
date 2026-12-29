/**
 * Opening a poster from the strip full size.
 *
 * Every poster carries its proportions as custom properties (`--poster-w`,
 * `--poster-h`) and either its full-size image (`data-poster-src`) or, for a
 * placeholder, a colour (`--poster-color`); the one dialog takes them over, so
 * there is a single modal on the page however many posters the strip holds.
 * While the dialog is open the strip stops drifting — the poster you clicked
 * should still be where you left it when you come back.
 */

export function initPosterCarousel(): void {
  const carousel = document.querySelector<HTMLElement>('[data-poster-carousel]');
  const dialog = carousel?.querySelector<HTMLDialogElement>('[data-poster-modal]');
  const frame = dialog?.querySelector<HTMLElement>('[data-poster-frame]');
  const image = dialog?.querySelector<HTMLImageElement>('[data-poster-image]');
  if (!carousel || !dialog || !frame || !image) return;

  // The client router can run this against a page it has already wired up.
  if (carousel.dataset.wired) return;
  carousel.dataset.wired = 'true';

  for (const button of carousel.querySelectorAll<HTMLButtonElement>('[data-poster-open]')) {
    button.addEventListener('click', () => {
      const poster = getComputedStyle(button);
      for (const name of ['--poster-color', '--poster-w', '--poster-h']) {
        frame.style.setProperty(name, poster.getPropertyValue(name));
      }

      const src = button.dataset.posterSrc;
      image.hidden = !src;
      if (src) {
        image.src = src;
        image.alt = button.dataset.posterName ?? '';
      } else {
        image.removeAttribute('src');
        image.alt = '';
      }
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
