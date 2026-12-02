/**
 * The rack: a spine pressed takes its case off the shelf.
 *
 * In order — the case slides out of its slot and turns to face the reader;
 * it can be turned over by dragging, or with the arrow keys, to read the back;
 * pressed, the lid swings open, the cassette lifts out and flies into the
 * deck, and the J-card unfolds across the screen into the project page, which
 * is its liner notes.
 *
 * Every spine is a real link and the stage has one too, so none of this is
 * between a reader and a project: it is what happens on the way.
 */
import { navigate } from 'astro:transitions/client';
import { enableKeys, loadTape, LOADED_KEY } from '@/scripts/tape-deck';

interface Tape {
  slug: string;
  href: string;
  title: string;
  summary: string;
  splash: string | null;
  bg: string;
  ink: string;
  tags: string[];
  date: string;
  interactive: boolean;
}

/** Where the case comes to rest: turned a little, so it reads as a box. */
const REST = { x: -14, y: 28 };

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** An animation that finishes at once when motion is turned down. */
function animate(el: Element, frames: Keyframe[], options: KeyframeAnimationOptions): Promise<void> {
  const animation = el.animate(frames, {
    fill: 'forwards',
    ...options,
    duration: reduced() ? 0 : options.duration,
  });
  return animation.finished.then(
    () => {
      try {
        animation.commitStyles();
      } catch {
        /* the element left the page mid-flight */
      }
      animation.cancel();
    },
    () => {},
  );
}

const center = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

export function initTapeRack(): void {
  const grid = document.querySelector<HTMLElement>('[data-project-grid]');
  const stage = document.querySelector<HTMLDialogElement>('[data-tape-stage]');
  if (!grid || !stage || stage.dataset.wired) return;
  stage.dataset.wired = '';

  const fly = stage.querySelector<HTMLElement>('[data-tape-fly]')!;
  const box = stage.querySelector<HTMLElement>('[data-tape-case]')!;
  const lid = stage.querySelector<HTMLElement>('[data-tape-lid]')!;
  const cassette = stage.querySelector<HTMLElement>('[data-tape-cassette]')!;
  const cover = stage.querySelector<HTMLElement>('[data-tape-cover]')!;
  const link = stage.querySelector<HTMLAnchorElement>('[data-tape-link]')!;

  let tape: Tape | null = null;
  let spine: HTMLElement | null = null;
  let rot = { ...REST };
  let busy = false;
  let opened = false;

  const pose = () => {
    box.style.transform = `rotateX(${rot.x}deg) rotateY(${rot.y}deg)`;
  };

  /**
   * The pose a case has on the shelf: lying on its side, spine to the room.
   * Seen from in front, that is the box turned a quarter so the spine faces
   * out, then laid down a quarter so the spine runs across.
   */
  const SHELVED = 'rotateZ(-90deg) rotateY(90deg)';

  /** Translate and scale that put the stage's case over a spine in the rack. */
  function shelfTransform(from: DOMRect): string {
    const at = center(from);
    const home = center(fly.getBoundingClientRect());
    // The case's spine is its height; on the shelf it is the slot's width.
    const scale = from.width / box.offsetHeight;
    return `translate(${at.x - home.x}px, ${at.y - home.y}px) scale(${scale})`;
  }

  function fill(t: Tape): void {
    stage!.style.setProperty('--tape-color', t.bg);
    stage!.style.setProperty('--tape-ink', t.ink);
    stage!.querySelectorAll('[data-tape-title]').forEach((el) => (el.textContent = t.title));
    stage!.querySelectorAll('[data-tape-summary]').forEach((el) => (el.textContent = t.summary));
    stage!.querySelector('[data-tape-name]')!.textContent = t.title;
    stage!.querySelector('[data-tape-tags]')!.textContent = t.tags.join(' · ');
    stage!.querySelector('[data-tape-date]')!.textContent = t.date;
    const img = stage!.querySelector<HTMLImageElement>('[data-tape-splash]')!;
    if (t.splash) {
      img.src = t.splash;
      img.hidden = false;
    } else {
      img.removeAttribute('src');
      img.hidden = true;
    }
    box.setAttribute(
      'aria-label',
      `${t.title}. Turn it with the arrow keys; press Enter to open it.`,
    );
    link.href = t.href;
  }

  async function takeOut(from: HTMLElement): Promise<void> {
    if (busy) return;
    busy = true;
    opened = false;
    spine = from;
    tape = JSON.parse(from.dataset.tape ?? 'null') as Tape;
    if (!tape) {
      busy = false;
      return;
    }
    fill(tape);
    lid.style.transform = '';
    cassette.style.visibility = '';
    fly.style.opacity = '';
    rot = { ...REST };
    stage!.showModal();
    stage!.removeAttribute('data-leaving');

    const from_ = from.getBoundingClientRect();
    from.setAttribute('data-out', '');
    // The slot is empty while its case is in the reader's hands.
    await Promise.all([
      animate(fly, [{ transform: shelfTransform(from_) }, { transform: 'none' }], {
        duration: 650,
        easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
      }),
      animate(
        box,
        [{ transform: SHELVED }, { transform: `rotateX(${REST.x}deg) rotateY(${REST.y}deg)` }],
        { duration: 650, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' },
      ),
    ]);
    pose();
    box.focus({ preventScroll: true });
    busy = false;
  }

  async function putBack(): Promise<void> {
    if (busy || !spine) return;
    busy = true;
    const to = spine.getBoundingClientRect();
    stage!.setAttribute('data-leaving', '');
    await Promise.all([
      animate(lid, [{ transform: 'none' }], { duration: 200 }),
      animate(fly, [{ transform: 'none' }, { transform: shelfTransform(to) }], {
        duration: 500,
        easing: 'cubic-bezier(0.55, 0, 0.45, 1)',
      }),
      animate(box, [{ transform: box.style.transform }, { transform: SHELVED }], {
        duration: 500,
        easing: 'cubic-bezier(0.55, 0, 0.45, 1)',
      }),
    ]);
    spine.removeAttribute('data-out');
    stage!.close();
    fly.style.transform = '';
    spine.focus({ preventScroll: true });
    spine = null;
    busy = false;
  }

  /** The cassette, lifted out of the tray and pushed into the deck. */
  async function insert(t: Tape): Promise<void> {
    const slot = document.querySelector<HTMLElement>('[data-deck-slot]');
    const from = cassette.getBoundingClientRect();
    if (!slot) return;
    const to = slot.getBoundingClientRect();

    // A stand-in, because the real one lives inside a 3D-transformed box in a
    // dialog, and nothing in there can travel to the sidebar. Sized as it
    // will be in the deck and sent back to where the tray's one is.
    const clone = document.createElement('div');
    clone.className = 'tape-in-flight';
    clone.style.left = `${to.left}px`;
    clone.style.top = `${to.top}px`;
    clone.style.width = `${to.width}px`;
    clone.innerHTML = cassette.innerHTML;
    // Inside the dialog, so it is in the top layer with everything else.
    stage!.append(clone);
    cassette.style.visibility = 'hidden';

    const a = center(from);
    const b = center(to);
    // Lying in the case it is upright; in the deck it is on its side. The
    // tray's bounding box is the turned one, so its long side is the height.
    const scale = Math.max(from.width, from.height) / to.width;
    // The deck may be off the top of a phone's screen. Aim at it anyway: the
    // tape leaves upward, toward where the deck is, and is waiting in it.
    await animate(
      clone,
      [
        { transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) rotate(90deg) scale(${scale})` },
        {
          transform: `translate(${(a.x - b.x) * 0.4}px, ${(a.y - b.y) * 0.4 - 40}px) rotate(20deg) scale(${(scale + 1) / 2})`,
          offset: 0.55,
        },
        { transform: 'none' },
      ],
      { duration: 900, easing: 'cubic-bezier(0.45, 0, 0.25, 1)' },
    );
    loadTape({ slug: t.slug, title: t.title, bg: t.bg, ink: t.ink });
    enableKeys();
    clone.remove();
  }

  /**
   * The J-card opens like a booklet — the cover swings back on its fold —
   * and the paper inside spreads until it is the page.
   */
  async function unfold(at: DOMRect): Promise<void> {
    const sheet = document.createElement('div');
    sheet.className = 'tape-sheet';
    const leaf = document.createElement('div');
    leaf.className = 'tape-leaf';
    leaf.style.left = `${at.left}px`;
    leaf.style.top = `${at.top}px`;
    leaf.style.width = `${at.width}px`;
    leaf.style.height = `${at.height}px`;
    // The cover's type is sized from the case's width, which the leaf is not
    // inside of.
    leaf.style.setProperty('--w', `${at.width}px`);
    leaf.innerHTML = `<div class="tape-leaf-front">${cover.innerHTML}</div><div class="tape-leaf-back"></div>`;
    stage!.append(sheet, leaf);

    const inset = (r: { l: number; t: number; w: number; h: number }) =>
      `inset(${r.t}px ${innerWidth - r.l - r.w}px ${innerHeight - r.t - r.h}px ${r.l}px)`;
    const page = { l: at.left, t: at.top, w: at.width, h: at.height };
    const spread = { l: at.left - at.width, t: at.top, w: at.width * 2, h: at.height };

    sheet.style.clipPath = inset(page);
    fly.style.opacity = '0';
    // Cover over to the left, showing the inside on both leaves.
    await Promise.all([
      animate(leaf, [{ transform: 'perspective(1600px) rotateY(0deg)' }, { transform: 'perspective(1600px) rotateY(-180deg)' }], {
        duration: 700,
        easing: 'cubic-bezier(0.45, 0, 0.25, 1)',
      }),
      animate(sheet, [{ clipPath: inset(page) }, { clipPath: inset(spread) }], {
        duration: 700,
        easing: 'cubic-bezier(0.45, 0, 0.25, 1)',
      }),
    ]);
    leaf.remove();
    // Then the spread takes the screen.
    await animate(sheet, [{ clipPath: inset(spread) }, { clipPath: 'inset(0px 0px 0px 0px)' }], {
      duration: 550,
      easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
    });
  }

  async function open(): Promise<void> {
    if (busy || !tape || opened) return;
    busy = true;
    opened = true;
    const t = tape;

    if (reduced()) {
      remember(t);
      navigate(t.href);
      return;
    }

    // Face on, so the lid swings toward the reader.
    rot = { x: 0, y: 0 };
    await animate(box, [{ transform: box.style.transform }, { transform: 'rotateX(0deg) rotateY(0deg)' }], {
      duration: 380,
      easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
    });
    pose();
    const front = cover.getBoundingClientRect();

    await animate(lid, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-150deg)' }], {
      duration: 650,
      easing: 'cubic-bezier(0.34, 1.3, 0.64, 1)',
    });

    await insert(t);
    await unfold(front);
    remember(t);
    navigate(t.href);
  }

  function remember(t: Tape): void {
    try {
      sessionStorage.setItem(LOADED_KEY, t.slug);
    } catch {
      /* no storage, no slide-in; the tape is in all the same */
    }
  }

  // ——— Wiring ———

  grid.addEventListener('click', (event) => {
    const item = (event.target as Element).closest<HTMLElement>('.home-item');
    if (!item || event.defaultPrevented) return;
    // A new tab, a new window, a download: the reader asked for the link.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    void takeOut(item);
  });

  // Turning it. A press that hardly moves is a press, and opens it.
  let drag: { id: number; x: number; y: number; moved: number; from: typeof rot } | null = null;

  box.addEventListener('pointerdown', (event) => {
    if (busy || opened) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0, from: { ...rot } };
    box.setPointerCapture(event.pointerId);
    box.setAttribute('data-dragging', '');
  });

  box.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    rot = {
      x: Math.max(-80, Math.min(80, drag.from.x - dy * 0.45)),
      y: drag.from.y + dx * 0.45,
    };
    pose();
  });

  const release = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const pressed = drag.moved < 6;
    drag = null;
    box.removeAttribute('data-dragging');
    if (pressed && event.type === 'pointerup') void open();
  };
  box.addEventListener('pointerup', release);
  box.addEventListener('pointercancel', release);

  box.addEventListener('keydown', (event) => {
    if (busy || opened) return;
    const step = 15;
    const turns: Record<string, () => void> = {
      ArrowLeft: () => (rot.y -= step),
      ArrowRight: () => (rot.y += step),
      ArrowUp: () => (rot.x = Math.min(80, rot.x + step)),
      ArrowDown: () => (rot.x = Math.max(-80, rot.x - step)),
    };
    if (turns[event.key]) {
      event.preventDefault();
      turns[event.key]();
      pose();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      void open();
    }
  });

  stage.querySelector('[data-tape-open]')?.addEventListener('click', () => void open());
  stage.querySelector('[data-tape-close]')?.addEventListener('click', () => void putBack());

  // Escape, and a press on the empty stage around the case: put it back.
  stage.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (!opened) void putBack();
  });
  stage.addEventListener('click', (event) => {
    if (event.target === stage || (event.target as Element).matches('[data-tape-scene]')) {
      if (!opened) void putBack();
    }
  });

  // The liner notes link is the quick way through: it skips the theatre but
  // still leaves the tape in the deck on the far side.
  link.addEventListener('click', () => tape && remember(tape));
}
