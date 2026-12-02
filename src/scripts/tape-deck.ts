/**
 * The tape deck's transport, and the one thing a project page asks of it:
 * tell me when play is pressed.
 *
 * A sketch used to boot the moment its page arrived. Now it waits for the
 * deck — `onPlay(initAlbers)` — so the tape is the switch, and a reader who
 * came for the notes is not made to download p5 to read them.
 */
import { navigate } from 'astro:transitions/client';

/** Set by the index as it hands a tape over, read by the page it lands on. */
export const LOADED_KEY = 'tape:inserted';

type Listener = () => void;

let playing = false;
let waiting: Listener[] = [];
let counterTimer: number | null = null;
let count = 0;

function deck(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-deck]');
}

function setStatus(root: HTMLElement, text: string): void {
  const status = root.querySelector<HTMLElement>('[data-deck-status]');
  if (status) status.textContent = text;
}

function tick(root: HTMLElement): void {
  const counter = root.querySelector<HTMLElement>('[data-deck-counter]');
  if (counter) counter.textContent = String(count % 1000).padStart(3, '0');
}

/**
 * Run `fn` once play is pressed on this page — now, if it already has been.
 * Forgotten on navigation, so a listener never outlives its page.
 */
export function onPlay(fn: Listener): void {
  if (playing) fn();
  else waiting.push(fn);
}

function play(root: HTMLElement): void {
  if (!root.hasAttribute('data-loaded') || playing) return;
  playing = true;
  root.setAttribute('data-playing', '');
  root.querySelector('[data-deck-play]')?.setAttribute('aria-pressed', 'true');
  setStatus(root, 'playing');
  counterTimer = window.setInterval(() => {
    count += 1;
    tick(root);
  }, 1000);
  const run = waiting;
  waiting = [];
  for (const fn of run) fn();
}

function stop(root: HTMLElement): void {
  playing = false;
  root.removeAttribute('data-playing');
  root.querySelector('[data-deck-play]')?.setAttribute('aria-pressed', 'false');
  if (counterTimer !== null) window.clearInterval(counterTimer);
  counterTimer = null;
  if (root.hasAttribute('data-loaded')) setStatus(root, 'stopped');
}

/**
 * Put a tape in. The index calls this as the flying cassette lands, and a
 * project page has one in already, from its markup.
 */
export function loadTape(tape: { slug: string; title: string; bg: string; ink: string }): void {
  const root = deck();
  if (!root) return;
  root.dataset.slug = tape.slug;
  root.style.setProperty('--tape-color', tape.bg);
  root.style.setProperty('--tape-ink', tape.ink);
  const label = root.querySelector<HTMLElement>('[data-deck-label]');
  if (label) label.textContent = tape.title;
  root.setAttribute('data-loaded', '');
  setStatus(root, 'loaded');
}

async function eject(root: HTMLElement): Promise<void> {
  stop(root);
  root.setAttribute('data-ejecting', '');
  setStatus(root, 'ejected');
  const cassette = root.querySelector<HTMLElement>('[data-deck-cassette]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (cassette && !reduce) {
    await cassette
      .animate(
        [{ transform: 'none' }, { transform: 'translateY(-60%)', opacity: 0 }],
        { duration: 380, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
      )
      .finished.catch(() => {});
  }
  // On a project page the tape goes back on the rack, which is the index.
  // On the index there is nowhere further back to go: the deck just empties.
  if (location.pathname !== '/') {
    navigate('/');
    return;
  }
  root.removeAttribute('data-loaded');
  root.removeAttribute('data-ejecting');
  cassette?.getAnimations().forEach((a) => a.cancel());
  setStatus(root, 'empty');
}

export function initTapeDeck(): void {
  const root = deck();
  if (!root || root.dataset.wired) return;
  root.dataset.wired = '';

  // Every page starts stopped: `astro:before-swap`, below, stops the last one,
  // since the sketch it was playing has just been torn down. Nothing is reset
  // here, because a page's `onPlay` calls may already have been made.
  count = 0;

  const playKey = root.querySelector<HTMLButtonElement>('[data-deck-play]');
  const stopKey = root.querySelector<HTMLButtonElement>('[data-deck-stop]');
  const ejectKey = root.querySelector<HTMLButtonElement>('[data-deck-eject]');

  playKey?.addEventListener('click', () => play(root));
  stopKey?.addEventListener('click', () => stop(root));
  ejectKey?.addEventListener('click', () => void eject(root));

  // Arrived from the rack with this tape: it slides the last of the way in,
  // finishing the push the index started.
  let inserted: string | null = null;
  try {
    inserted = sessionStorage.getItem(LOADED_KEY);
    sessionStorage.removeItem(LOADED_KEY);
  } catch {
    /* storage off; the tape is simply already in */
  }
  if (inserted && inserted === root.dataset.slug) root.setAttribute('data-arrived', '');
}

/** The index's deck keys come alive once something is loaded. */
export function enableKeys(): void {
  const root = deck();
  root?.querySelectorAll<HTMLButtonElement>('.deck-key').forEach((key) => (key.disabled = false));
}

document.addEventListener('astro:before-swap', () => {
  playing = false;
  waiting = [];
  if (counterTimer !== null) window.clearInterval(counterTimer);
  counterTimer = null;
});
