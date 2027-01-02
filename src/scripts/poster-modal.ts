/**
 * Opening a poster full size, from about's strip or from the gallery.
 *
 * Every poster carries its proportions as custom properties (`--poster-w`,
 * `--poster-h`) and either its full-size image (`data-poster-src`) or, for a
 * placeholder, a colour (`--poster-color`); the one dialog takes them over, so
 * there is a single modal on the page however many posters it holds. While
 * the dialog is open the `[data-posters]` element is marked `data-open`, and
 * the strip stops drifting on it — the poster you clicked should still be
 * where you left it when you come back.
 *
 * On a touch screen an open poster is swiped: sideways to the ones either side
 * of it, down to close.
 */
import { swipeOf } from '@/lib/poster-swipe';

/** For anyone who has asked for less motion, a poster stays still under the pointer too. */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** A phone or a tablet: the same query as the touch rules in `posters.css` and `carousel.css`. */
export const touch = matchMedia('(hover: none) and (pointer: coarse)');

/** Narrow enough, held upright, for the gallery's copy of a poster to fill at two pixels to one. */
const phone = matchMedia('(hover: none) and (pointer: coarse) and (max-width: 480px)');

export function playMoving(moving: HTMLImageElement): void {
  if (reducedMotion.matches || moving.hasAttribute('src')) return;
  moving.src = moving.dataset.posterMoving!;
}

export function stopMoving(moving: HTMLImageElement): void {
  moving.removeAttribute('src');
  delete moving.dataset.playing;
}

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
  const play = () => playMoving(moving);
  const stop = () => {
    // On a touch screen it is the strip's position that decides, not this.
    if (touch.matches) return;
    // Left by the pointer but still focused, or the other way round: it keeps moving.
    if (button.matches(':hover, :focus-visible')) return;
    stopMoving(moving);
  };

  moving.addEventListener('load', () => {
    if (moving.hasAttribute('src')) moving.dataset.playing = '';
  });
  button.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') play();
  });
  button.addEventListener('pointerleave', stop);
  button.addEventListener('focus', () => {
    if (!touch.matches && button.matches(':focus-visible')) play();
  });
  button.addEventListener('blur', stop);
}

/** The curve the poster travels on, quick out of its place and easing in. */
const EASE = 'cubic-bezier(0.22, 0.61, 0.36, 1)';
const TRAVEL = 380;

/**
 * The transform that lays the open poster's frame over a thumbnail: moved to
 * its corner and scaled to its size, from the frame's own top-left corner.
 * The two share a ratio, so the scale is the same either way to the pixel.
 */
function over(frame: DOMRect, thumb: DOMRect): string {
  const x = thumb.left - frame.left;
  const y = thumb.top - frame.top;
  return `translate(${x}px, ${y}px) scale(${thumb.width / frame.width}, ${thumb.height / frame.height})`;
}

/**
 * The backdrop darkens and lifts with the poster. Animating a pseudo-element
 * is newer than the rest of this, so a browser that will not is left with a
 * backdrop that simply comes and goes.
 */
function fadeBackdrop(dialog: HTMLDialogElement, from: number, to: number): Animation | null {
  try {
    return dialog.animate(
      { opacity: [from, to] },
      { duration: TRAVEL, easing: EASE, fill: 'forwards', pseudoElement: '::backdrop' },
    );
  } catch {
    return null;
  }
}

/**
 * Fetches a poster's full-size file, filling `bar` as the bytes come in, and
 * hands back an address for the whole of it. The modal's copies run to a few
 * megabytes for an animated poster, and drawn straight into an `<img>` one
 * arrives in bands, or stands empty; read here first, it is shown only once
 * all of it is in hand. A response that does not say how long it is leaves the
 * bar running without a length. If the fetch fails the plain address comes
 * back, and the `<img>` tries for itself.
 */
async function fetchPoster(src: string, bar: HTMLElement, signal: AbortSignal): Promise<string> {
  try {
    const response = await fetch(src, { signal });
    if (!response.ok || !response.body) return src;
    const total = Number(response.headers.get('Content-Length')) || 0;
    if (!total) bar.dataset.unmeasured = '';

    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (total) bar.style.setProperty('--progress', String(Math.min(1, received / total)));
    }
    return URL.createObjectURL(new Blob(chunks, { type: response.headers.get('Content-Type') ?? '' }));
  } catch (error) {
    if (signal.aborted) throw error;
    return src;
  }
}

/** A file that arrives this quickly never shows the bar, rather than flashing it. */
const PROGRESS_DELAY = 150;

export function initPosterModal(): void {
  const posters = document.querySelector<HTMLElement>('[data-posters]');
  const dialog = posters?.querySelector<HTMLDialogElement>('[data-poster-modal]');
  const frame = dialog?.querySelector<HTMLElement>('[data-poster-frame]');
  const image = dialog?.querySelector<HTMLImageElement>('[data-poster-image]');
  const caption = dialog?.querySelector<HTMLElement>('[data-poster-caption]');
  const date = caption?.querySelector<HTMLTimeElement>('[data-poster-date]');
  const title = caption?.querySelector<HTMLElement>('[data-poster-title]');
  const placeholder = dialog?.querySelector<HTMLImageElement>('[data-poster-placeholder]');
  const progress = dialog?.querySelector<HTMLElement>('[data-poster-progress]');
  if (!posters || !dialog || !frame || !image || !caption || !date || !title || !placeholder || !progress) return;

  // The client router can run this against a page it has already wired up.
  if (posters.dataset.wired) return;
  posters.dataset.wired = 'true';

  // The poster that was opened, to travel back into when it closes.
  let opener: HTMLButtonElement | null = null;
  let closing = false;

  // The poster being fetched, to abandon if the modal closes or another
  // opens first, and the address of the last one fetched, to let go of.
  let loading: AbortController | null = null;
  let fetched = '';
  const letGo = () => {
    loading?.abort();
    loading = null;
    if (fetched) URL.revokeObjectURL(fetched);
    fetched = '';
  };

  const load = async (src: string) => {
    letGo();
    const controller = new AbortController();
    loading = controller;
    delete frame.dataset.loaded;
    delete progress.dataset.unmeasured;
    progress.style.setProperty('--progress', '0');
    progress.hidden = true;
    const showBar = setTimeout(() => (progress.hidden = false), PROGRESS_DELAY);
    controller.signal.addEventListener('abort', () => clearTimeout(showBar));

    let address: string;
    try {
      address = await fetchPoster(src, progress, controller.signal);
    } catch {
      return;
    }
    if (address !== src) fetched = address;
    image.src = address;
    // Decoded before it is shown, so it is painted whole, at once.
    await image.decode().catch(() => {});
    if (controller.signal.aborted) return;
    clearTimeout(showBar);
    progress.hidden = true;
    frame.dataset.loaded = '';
  };

  // A poster grows out of its place on the page to full size, and shrinks
  // back into it when it closes, so a reader sees where it came from and
  // where it went. The strip is held still while the dialog is open, so the
  // thumbnail is still there to go back to.
  const thumbOf = (button: HTMLButtonElement) => button.querySelector('img:not([data-poster-moving])') ?? button;

  /** The frame back in its own place, whatever was moving it. */
  const settle = () => {
    for (const animation of frame.getAnimations()) animation.cancel();
    frame.style.transform = '';
  };

  const close = () => {
    if (closing || !dialog.open) return;
    // Swiped to, the poster may be well off to the side of the strip, or down
    // the gallery: bring its place into view for it to go back to.
    if (touch.matches) opener?.scrollIntoView({ block: 'nearest', inline: 'center' });
    // Pulled down, it sets off from where the finger left it.
    const from = frame.style.transform || 'none';
    settle();
    // No place to go back to if the gallery has not let the poster in yet.
    if (reducedMotion.matches || !opener?.getClientRects().length) {
      dialog.close();
      return;
    }

    closing = true;
    caption.hidden = true;
    const travel = frame.animate(
      { transform: [from, over(frame.getBoundingClientRect(), thumbOf(opener).getBoundingClientRect())] },
      { duration: TRAVEL, easing: EASE, fill: 'forwards' },
    );
    const backdrop = fadeBackdrop(dialog, 1, 0);
    travel.finished.then(() => {
      dialog.close();
      travel.cancel();
      backdrop?.cancel();
      closing = false;
    });
  };

  /** Puts a button's poster in the frame, and its caption under it. */
  const show = (button: HTMLButtonElement) => {
    const poster = getComputedStyle(button);
    for (const name of ['--poster-color', '--poster-w', '--poster-h']) {
      frame.style.setProperty(name, poster.getPropertyValue(name));
    }

    // An animated poster's gallery copy is sharp enough for a phone, at half the weight.
    const src = (phone.matches && button.dataset.posterPhone) || button.dataset.posterSrc;
    image.hidden = !src;
    image.removeAttribute('src');
    image.alt = src ? (button.dataset.posterName ?? '') : '';

    // A placeholder has no file, so no caption.
    const { posterDate, posterDateLabel, posterTitle } = button.dataset;
    caption.hidden = !posterTitle;
    date.dateTime = posterDate ?? '';
    date.textContent = posterDateLabel ?? '';
    title.textContent = posterTitle ?? '';

    // The thumbnail stands in, blurred, under the full-size image until it
    // has all arrived, so the poster travelling out of the page is never an
    // empty box, and never a small picture stretched large and pretending
    // to be the real one.
    const thumb = thumbOf(button);
    // One swiped to may not have been on screen yet, and so not have picked a
    // file: its plain address does.
    const still = thumb instanceof HTMLImageElement ? thumb.currentSrc || thumb.src : '';
    placeholder.hidden = !still;
    if (still) placeholder.src = still;
    if (src) {
      load(src);
    } else {
      letGo();
      progress.hidden = true;
    }

    opener = button;
  };

  for (const button of posters.querySelectorAll<HTMLButtonElement>('[data-poster-open]')) {
    const moving = button.querySelector<HTMLImageElement>('[data-poster-moving]');
    if (moving) playOnHover(button, moving);

    button.addEventListener('click', () => {
      show(button);
      posters.dataset.open = 'true';
      dialog.showModal();
      pull = null;
      noteZoom();
      window.visualViewport?.addEventListener('resize', noteZoom);

      if (reducedMotion.matches) return;
      frame.animate(
        { transform: [over(frame.getBoundingClientRect(), thumbOf(button).getBoundingClientRect()), 'none'] },
        { duration: TRAVEL, easing: EASE },
      );
      fadeBackdrop(dialog, 0, 1)?.finished.then((animation) => animation.cancel());
      // The caption and the close button are not part of the poster, and
      // scaled down with it they would be a smear: they come in once it has
      // arrived.
      for (const part of [caption, dialog.querySelector('[data-poster-close]')]) {
        part?.animate({ opacity: [0, 1] }, { duration: 160, delay: TRAVEL - 60, fill: 'backwards' });
      }
    });
  }

  // Every poster once, in the page's order: the strip's repeats are left out.
  const order = [...posters.querySelectorAll<HTMLButtonElement>('[data-poster-open]')].filter(
    (button) => !button.closest('[data-poster-repeat]'),
  );
  const beside = (step: number) => (opener ? order[order.indexOf(opener) + step] : undefined);

  /** Off one side with the poster that is open, and in from the other with the next. */
  const turnTo = async (button: HTMLButtonElement, step: number) => {
    const from = frame.style.transform || 'none';
    settle();
    if (reducedMotion.matches) return show(button);
    const away = (side: number) => `translateX(${side * window.innerWidth}px)`;
    try {
      await frame.animate(
        { transform: [from, away(-step)] },
        { duration: 140, easing: 'ease-in', fill: 'forwards' },
      ).finished;
    } catch {
      // Closed, or swiped again, before it had gone.
      return;
    }
    settle();
    show(button);
    frame.animate({ transform: [away(step), 'none'] }, { duration: 260, easing: EASE });
  };

  /** The finger on the poster, and which way it has set off. Kept after it lifts, for the click that may follow. */
  let pull: { id: number; x: number; y: number; at: number; axis?: 'x' | 'y'; done?: boolean } | null = null;

  /** Short of a swipe, the poster goes back where it was. */
  const springBack = () => {
    const from = frame.style.transform;
    settle();
    if (from && !reducedMotion.matches) {
      frame.animate({ transform: [from, 'none'] }, { duration: 200, easing: EASE });
    }
  };

  dialog.addEventListener('pointerdown', (event) => {
    if (!touch.matches || closing) return;
    // A second finger is a pinch, and a zoomed poster is being panned.
    if (!event.isPrimary || dialog.hasAttribute('data-zoomed')) {
      if (pull && !pull.done) springBack();
      pull = null;
      return;
    }
    pull = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp };
  });

  dialog.addEventListener('pointermove', (event) => {
    if (!pull || pull.done || closing || event.pointerId !== pull.id) return;
    const dx = event.clientX - pull.x;
    const dy = event.clientY - pull.y;
    if (!pull.axis) {
      if (Math.hypot(dx, dy) < 8) return;
      pull.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      settle();
    }
    // Past the first poster or the last it drags, so the end can be felt.
    const give = beside(dx < 0 ? 1 : -1) ? 1 : 0.25;
    frame.style.transform =
      pull.axis === 'x' ? `translateX(${dx * give}px)` : `translateY(${Math.max(0, dy)}px)`;
  });

  dialog.addEventListener('pointerup', (event) => {
    if (!pull?.axis || pull.done || closing || event.pointerId !== pull.id) return;
    pull.done = true;
    // Only the way it set off counts, however it wandered after.
    const swipe = swipeOf({
      dx: pull.axis === 'x' ? event.clientX - pull.x : 0,
      dy: pull.axis === 'y' ? event.clientY - pull.y : 0,
      ms: event.timeStamp - pull.at,
    });
    if (swipe === 'close') return close();
    const step = swipe === 'next' ? 1 : -1;
    const button = swipe && beside(step);
    if (button) turnTo(button, step);
    else springBack();
  });

  dialog.addEventListener('pointercancel', () => {
    if (pull && !pull.done) springBack();
    pull = null;
  });

  const noteZoom = () => {
    dialog.toggleAttribute('data-zoomed', (window.visualViewport?.scale ?? 1) > 1.01);
  };

  dialog.querySelector('[data-poster-close]')?.addEventListener('click', close);

  // A click that lands on the dialog itself and not on anything in it is a
  // click on the backdrop, which closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog && !pull?.axis) close();
  });

  // Esc closes it the same way, travelling home, rather than the browser's
  // own way, which is at once.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });

  dialog.addEventListener('close', () => {
    delete posters.dataset.open;
    window.visualViewport?.removeEventListener('resize', noteZoom);
    letGo();
    progress.hidden = true;
  });
}
