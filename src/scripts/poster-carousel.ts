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

/** For anyone who has asked for less motion, a poster stays still under the pointer too. */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * An animated poster moves while it is pointed at or focused — the same two
 * moments it comes up in colour — and stands still on its first frame
 * otherwise.
 *
 * The moving copy is given its source when the poster is pointed at and
 * loses it when the pointer leaves, so nothing is fetched for a poster nobody
 * points at, and each time it starts again from the first frame, the frame
 * the still underneath has been showing.
 */
function playOnHover(button: HTMLButtonElement, moving: HTMLImageElement): void {
  const play = () => {
    if (reducedMotion.matches || moving.hasAttribute('src')) return;
    moving.src = moving.dataset.posterMoving!;
  };
  const stop = () => {
    // Left by the pointer but still focused, or the other way round: it keeps moving.
    if (button.matches(':hover, :focus-visible')) return;
    moving.removeAttribute('src');
    delete moving.dataset.playing;
  };

  moving.addEventListener('load', () => {
    if (moving.hasAttribute('src')) moving.dataset.playing = '';
  });
  button.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') play();
  });
  button.addEventListener('pointerleave', stop);
  button.addEventListener('focus', () => {
    if (button.matches(':focus-visible')) play();
  });
  button.addEventListener('blur', stop);
}

export function initPosterCarousel(): void {
  const carousel = document.querySelector<HTMLElement>('[data-poster-carousel]');
  const dialog = carousel?.querySelector<HTMLDialogElement>('[data-poster-modal]');
  const frame = dialog?.querySelector<HTMLElement>('[data-poster-frame]');
  const image = dialog?.querySelector<HTMLImageElement>('[data-poster-image]');
  const caption = dialog?.querySelector<HTMLElement>('[data-poster-caption]');
  const date = caption?.querySelector<HTMLTimeElement>('[data-poster-date]');
  const title = caption?.querySelector<HTMLElement>('[data-poster-title]');
  if (!carousel || !dialog || !frame || !image || !caption || !date || !title) return;

  // The client router can run this against a page it has already wired up.
  if (carousel.dataset.wired) return;
  carousel.dataset.wired = 'true';

  for (const button of carousel.querySelectorAll<HTMLButtonElement>('[data-poster-open]')) {
    const moving = button.querySelector<HTMLImageElement>('[data-poster-moving]');
    if (moving) playOnHover(button, moving);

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

      // A placeholder has no file, so no caption.
      const { posterDate, posterDateLabel, posterTitle } = button.dataset;
      caption.hidden = !posterTitle;
      date.dateTime = posterDate ?? '';
      date.textContent = posterDateLabel ?? '';
      title.textContent = posterTitle ?? '';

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
