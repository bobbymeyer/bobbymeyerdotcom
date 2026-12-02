/**
 * The rack and the deck in real 3D.
 *
 * The page keeps its HTML: the rack is still a grid of links, the deck a row
 * of buttons, and CSS still decides where everything is. This draws a model
 * over each of those elements, read from where they are on screen every frame
 * — the wooden organiser over `.home-rack`, a cassette case behind every
 * spine, the deck's body and keys under its buttons — and the HTML goes clear
 * on top, so a click, a tab, a filter and a screen reader all land on the same
 * things they always did. One CSS pixel is one unit at the screen's plane.
 *
 * Two layers. The rack and the deck are drawn behind the page; a case taken
 * off the shelf moves to a second canvas above a sheet of paper laid over
 * everything else, where it can be turned over, opened, and the tape sent to
 * the deck.
 *
 * Without WebGL none of this starts, and the page is the flat CSS version:
 * the same rack and deck, the spines plain links.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { navigate } from 'astro:transitions/client';
import { enableKeys, loadTape, LOADED_KEY } from '@/scripts/tape-deck';
import {
  CASE,
  TAPE,
  buildCase,
  buildDeck,
  buildJCard,
  buildRack,
  fit,
  keyMat,
  type CaseModel,
  type DeckModel,
  type JCardModel,
  type RackModel,
} from './models';
import {
  backTexture,
  coverTexture,
  fontsReady,
  inlayTexture,
  setAnisotropy,
  spineTexture,
  type Tape,
} from './textures';
import { ease, reducedMotion, tween, tweening, wait } from './tween';

// ——— Layers ———

interface Layer {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  light: THREE.DirectionalLight;
}

let A: Layer | null = null;
let B: Layer | null = null;
let camera: THREE.PerspectiveCamera;
let catcher: THREE.Mesh;
let vw = 0;
let vh = 0;
let dirty = true;
let failed = false;

const FOV = 30;
/** Where the light comes from: above, to the left, in front. */
const LIGHT_DIR = new THREE.Vector3(-0.45, 0.7, 1).normalize();

const invalidate = () => {
  dirty = true;
};

function layer(container: HTMLElement, className: string, reflect: number): Layer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.className = className;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = reflect;
  pmrem.dispose();

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cfc6, 1.1));
  const light = new THREE.DirectionalLight(0xffffff, 2.1);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.8;
  light.shadow.radius = 4;
  scene.add(light, light.target);
  return { renderer, scene, light };
}

function ensureLayers(): boolean {
  if (A && B) return true;
  if (failed) return false;
  const container = document.querySelector<HTMLElement>('[data-tape3d]');
  if (!container) return false;
  try {
    // The page's layer reflects less: thirty glossy spines catching the same
    // window wash their colours out, where one case in the hand wants it.
    A = layer(container, 'tape3d-canvas tape3d-canvas--page', 0.22);
    B = layer(container, 'tape3d-canvas tape3d-canvas--stage', 0.55);
  } catch (error) {
    console.warn('tape3d: no WebGL, staying flat', error);
    failed = true;
    A?.renderer.dispose();
    A = B = null;
    return false;
  }
  setAnisotropy(A.renderer.capabilities.getMaxAnisotropy());
  camera = new THREE.PerspectiveCamera(FOV, 1, 10, 20000);

  // The paper the stage's case floats over takes its shadow.
  catcher = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShadowMaterial({ opacity: 0.2 }),
  );
  catcher.receiveShadow = true;
  B.scene.add(catcher);

  addEventListener('scroll', invalidate, { passive: true });
  addEventListener('resize', invalidate);
  requestAnimationFrame(loop);
  return true;
}

function resize(w: number, h: number): void {
  vw = w;
  vh = h;
  for (const L of [A!, B!]) {
    L.renderer.setSize(w, h, false);
    const cam = L.light.shadow.camera as THREE.OrthographicCamera;
    const m = Math.max(w, h) * 0.75;
    cam.left = -m;
    cam.right = m;
    cam.top = m;
    cam.bottom = -m;
    cam.near = 10;
    cam.far = 8000;
    cam.updateProjectionMatrix();
    L.light.position.copy(LIGHT_DIR).multiplyScalar(3000);
    L.light.target.position.set(0, 0, 0);
  }
  camera.aspect = w / h;
  camera.position.set(0, 0, h / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
  camera.updateProjectionMatrix();
  catcher.scale.set(w * 3, h * 3, 1);
}

/** Page coordinates to scene: the screen's plane is z = 0, y up. */
const X = (px: number) => px - vw / 2;
const Y = (py: number) => vh / 2 - py;

// ——— What is on this page ———

interface Spine {
  el: HTMLElement;
  tape: Tape;
  model: CaseModel;
  pull: number;
  target: number;
  staged: boolean;
}

interface Page {
  body: HTMLElement;
  rackEl: HTMLElement | null;
  gridEl: HTMLElement | null;
  rack: RackModel | null;
  spines: Spine[];
  rail: number;
  cols: number[];
  gap: number;
  deckEl: HTMLElement | null;
  deck: DeckModel | null;
  keys: HTMLButtonElement[];
  held: Set<HTMLButtonElement>;
  slide: number;
  hideDeckTape: boolean;
  label: string;
  off: (() => void)[];
}

let page: Page | null = null;

/** A case lying on its side, spine to the room. See `CASE` for its axes. */
const SHELVED = new THREE.Quaternion()
  .setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2)
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2));

function measure(p: Page): void {
  if (p.rackEl) p.rail = parseFloat(getComputedStyle(p.rackEl).paddingLeft) || 8;
  if (p.gridEl) {
    const cs = getComputedStyle(p.gridEl);
    p.cols = cs.gridTemplateColumns.split(' ').map(parseFloat).filter((n) => !Number.isNaN(n));
    p.gap = parseFloat(cs.columnGap) || 0;
  }
  invalidate();
}

function buildPage(): void {
  if (!A) return;
  const body = document.body;
  if (page?.body === body) return;
  teardownPage();

  const rackEl = document.querySelector<HTMLElement>('.home-rack');
  const gridEl = document.querySelector<HTMLElement>('[data-project-grid]');
  const deckEl = document.querySelector<HTMLElement>('[data-deck]');
  if (!rackEl && !deckEl) return;

  const p: Page = {
    body,
    rackEl,
    gridEl,
    rack: null,
    spines: [],
    rail: 8,
    cols: [],
    gap: 0,
    deckEl,
    deck: null,
    keys: [],
    held: new Set(),
    slide: 0,
    hideDeckTape: false,
    label: '',
    off: [],
  };
  page = p;

  const on = <K extends keyof HTMLElementEventMap>(
    el: HTMLElement,
    type: K,
    fn: (e: HTMLElementEventMap[K]) => void,
  ) => {
    el.addEventListener(type, fn);
    p.off.push(() => el.removeEventListener(type, fn));
  };

  if (rackEl && gridEl) {
    p.rack = buildRack();
    A.scene.add(p.rack.group);
    for (const el of gridEl.querySelectorAll<HTMLElement>('.home-item')) {
      const tape = JSON.parse(el.dataset.tape ?? 'null') as Tape | null;
      if (!tape) continue;
      const model = buildCase(spineTexture(tape), tape);
      A.scene.add(model.group);
      const spine: Spine = { el, tape, model, pull: 0, target: 0, staged: false };
      p.spines.push(spine);
      // Pointing at a spine with a mouse, or tabbing to it, draws the case
      // part way out. Not a finger: a tap has no leave, and the case would
      // be left hanging out of the rack.
      const out = (e?: Event) => {
        if (e instanceof PointerEvent && e.pointerType !== 'mouse') return;
        spine.target = CASE.W * 0.22;
        invalidate();
      };
      const back = () => {
        spine.target = 0;
        invalidate();
      };
      on(el, 'pointerenter', out);
      on(el, 'pointerleave', back);
      on(el, 'focus', out);
      on(el, 'blur', back);
    }
    // A press takes the case off the shelf, unless the reader asked for the
    // link itself: a new tab, a new window.
    on(gridEl, 'click', (event) => {
      const item = (event.target as Element).closest<HTMLElement>('.home-item');
      if (!item || event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const spine = p.spines.find((s) => s.el === item);
      if (!spine) return;
      event.preventDefault();
      void pick(spine);
    });
    const hidden = new MutationObserver(() => measure(p));
    hidden.observe(gridEl, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    p.off.push(() => hidden.disconnect());
  }

  if (deckEl) {
    p.keys = [...deckEl.querySelectorAll<HTMLButtonElement>('.deck-key')];
    p.deck = buildDeck(p.keys.length);
    A.scene.add(p.deck.group);
    for (const key of p.keys) {
      on(key, 'pointerdown', () => {
        p.held.add(key);
        invalidate();
      });
      const up = () => {
        p.held.delete(key);
        invalidate();
      };
      on(key, 'pointerup', up);
      on(key, 'pointerleave', up);
    }
    const watch = new MutationObserver(() => deckChanged(p));
    watch.observe(deckEl, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-loaded', 'data-playing', 'data-ejecting', 'style', 'disabled', 'aria-pressed'],
      characterData: true,
      childList: true,
    });
    p.off.push(() => watch.disconnect());
    deckChanged(p);
    // Arrived from the rack: the tape finishes going in.
    if (deckEl.hasAttribute('data-arrived')) {
      p.slide = 1;
      void wait(120).then(() =>
        tween(650, (k) => {
          p.slide = 1 - k;
        }, ease.out),
      );
    }
  }

  const ro = new ResizeObserver(() => measure(p));
  ro.observe(document.body);
  if (rackEl) ro.observe(rackEl);
  p.off.push(() => ro.disconnect());
  measure(p);

  document.documentElement.classList.add('tape3d');
  invalidate();
}

function teardownPage(): void {
  if (!page || !A) return;
  for (const s of page.spines) {
    s.model.group.removeFromParent();
    s.model.dispose();
  }
  if (page.rack) {
    page.rack.group.removeFromParent();
    page.rack.dispose();
  }
  if (page.deck) {
    page.deck.group.removeFromParent();
    page.deck.dispose();
  }
  page.off.forEach((f) => f());
  page = null;
  clearStage();
  invalidate();
}

/** The deck's HTML is the deck's state; the model follows it. */
function deckChanged(p: Page): void {
  const el = p.deckEl!;
  const deck = p.deck!;
  const loaded = el.hasAttribute('data-loaded');
  const bg = el.style.getPropertyValue('--tape-color').trim();
  const ink = el.style.getPropertyValue('--tape-ink').trim() || '#fff';
  const title = el.querySelector('[data-deck-label]')?.textContent?.trim() ?? '';
  const sig = `${loaded}|${bg}|${ink}|${title}`;
  if (loaded && bg && sig !== p.label) deck.cassette.setLabel({ title, bg, ink });
  p.label = sig;
  deck.cassette.group.visible = loaded && !p.hideDeckTape;
  if (el.hasAttribute('data-ejecting') && p.slide === 0) {
    void tween(360, (k) => {
      p.slide = -k * 1.4;
    }, ease.in);
  }
  invalidate();
}

// ——— Each frame ———

function syncRack(p: Page): boolean {
  const { rackEl, gridEl, rack } = p;
  if (!rackEl || !gridEl || !rack) return false;
  const r = rackEl.getBoundingClientRect();
  const near = r.bottom > -300 && r.top < vh + 300;
  rack.group.visible = near;
  let moving = false;
  let depth = 0;

  for (const s of p.spines) {
    if (s.staged) continue;
    const box = s.el.getBoundingClientRect();
    const g = s.model.group;
    if (!near || box.width === 0) {
      g.visible = false;
      continue;
    }
    g.visible = true;
    const k = box.width / CASE.H;
    depth = Math.max(depth, CASE.W * k);
    const d = s.target - s.pull;
    if (Math.abs(d) > 0.05) {
      s.pull += d * 0.22;
      moving = true;
    } else s.pull = s.target;
    g.position.set(X(box.left + box.width / 2), Y(box.top + box.height / 2), -(CASE.W * k) / 2 + s.pull * k);
    g.quaternion.copy(SHELVED);
    g.scale.setScalar(k);
  }
  if (!near) return moving;

  const D = depth || 80;
  const cx = X(r.left + r.width / 2);
  const cy = Y(r.top + r.height / 2);
  const rail = p.rail;
  // The back of the box, behind the deepest case.
  fit(rack.back, cx, cy, r.width - 2, r.height - 2, -D, 8);
  // The frame, standing a little proud of the spines.
  const [top, bottom, left, right] = rack.boards;
  fit(top, cx, Y(r.top + rail / 2), r.width, rail, 4, D + 12);
  fit(bottom, cx, Y(r.bottom - rail / 2), r.width, rail, 4, D + 12);
  fit(left, X(r.left + rail / 2), cy, rail, r.height, 4, D + 12);
  fit(right, X(r.right - rail / 2), cy, rail, r.height, 4, D + 12);

  // A divider in every column gap, read off the grid's own tracks.
  const g = gridEl.getBoundingClientRect();
  let x = g.left;
  let used = 0;
  for (let i = 0; i < p.cols.length - 1; i += 1) {
    x += p.cols[i];
    if (p.gap > 0) {
      fit(rack.divider(used), X(x + p.gap / 2), Y(g.top + g.height / 2), p.gap, g.height, 2, D + 10);
      rack.dividers[used].visible = true;
      used += 1;
    }
    x += p.gap;
  }
  for (let i = used; i < rack.dividers.length; i += 1) rack.dividers[i].visible = false;
  return moving;
}

let spinAt = 0;

function syncDeck(p: Page, dt: number): boolean {
  const { deckEl, deck } = p;
  if (!deckEl || !deck) return false;
  const d = deckEl.getBoundingClientRect();
  const near = d.bottom > -100 && d.top < vh + 100;
  deck.group.visible = near;
  if (!near) return false;

  const well = deckEl.querySelector('.deck-well')!.getBoundingClientRect();
  const slot = deckEl.querySelector('[data-deck-slot]')!.getBoundingClientRect();
  const c = (rect: DOMRect) => [X(rect.left + rect.width / 2), Y(rect.top + rect.height / 2)] as const;

  fit(deck.body, ...c(d), d.width, d.height, 0, 40);
  fit(deck.plate, ...c(well), well.width, well.height, 3, 3);
  fit(deck.bay, ...c(slot), slot.width, slot.height, 3.3, 0.6);
  fit(deck.glass, ...c(slot), slot.width, slot.height, 18, 0.8);

  const k = (slot.width * 0.9) / TAPE.W;
  const [sx, sy] = c(slot);
  deck.cassette.group.position.set(sx, sy + p.slide * slot.height, 3.6 + (TAPE.T * k) / 2);
  deck.cassette.group.scale.setScalar(k);

  p.keys.forEach((key, i) => {
    const rect = key.getBoundingClientRect();
    const down = key.getAttribute('aria-pressed') === 'true' || p.held.has(key);
    const mesh = deck.keys[i];
    fit(mesh, ...c(rect), rect.width, rect.height, down ? 4 : 9, 12);
    mesh.material = key.disabled ? keyMat.off : down ? keyMat.pressed : keyMat.live;
  });

  const playing = deckEl.hasAttribute('data-playing');
  if (playing) {
    spinAt += dt;
    deck.cassette.reels[0].rotation.z = -spinAt * 3.6;
    deck.cassette.reels[1].rotation.z = -spinAt * 5.2;
  }
  return playing;
}

let last = 0;

function loop(now: number): void {
  requestAnimationFrame(loop);
  if (!A || !B) return;
  const dt = Math.min(0.1, (now - (last || now)) / 1000);
  last = now;
  if (!dirty && !tweening() && !busyFrames && !stage) return;
  dirty = false;
  if (innerWidth !== vw || innerHeight !== vh) resize(innerWidth, innerHeight);

  let moving = false;
  if (page) {
    moving = syncRack(page) || moving;
    moving = syncDeck(page, dt) || moving;
  }
  busyFrames = moving ? 2 : Math.max(0, busyFrames - 1);
  A.renderer.render(A.scene, camera);
  if (stage || stageDirty) {
    B.renderer.render(B.scene, camera);
    stageDirty = false;
  }
}

let busyFrames = 0;
let stageDirty = false;

// ——— The stage ———

interface Stage {
  spine: Spine;
  euler: THREE.Euler;
  busy: boolean;
  opened: boolean;
  maps: { cover: THREE.Texture; back: THREE.Texture; inlay: THREE.Texture };
  jcard: JCardModel | null;
  flying: THREE.Object3D | null;
  ui: HTMLElement;
  veil: HTMLElement;
  hit: HTMLElement;
}

let stage: Stage | null = null;
const REST = new THREE.Euler(-0.22, 0.48, 0);

function stagePose() {
  const k = Math.min((vh * 0.54) / CASE.H, (vw * 0.6) / (CASE.W * 1.35));
  return { pos: new THREE.Vector3(0, vh * 0.05, 140), k };
}

function shelfPose(spine: Spine) {
  const box = spine.el.getBoundingClientRect();
  const k = box.width / CASE.H;
  return {
    pos: new THREE.Vector3(X(box.left + box.width / 2), Y(box.top + box.height / 2), -(CASE.W * k) / 2),
    k,
  };
}

/** Move an object to a pose, from wherever it is now. */
function travel(
  obj: THREE.Object3D,
  to: { pos: THREE.Vector3; quat: THREE.Quaternion; k: number },
  ms: number,
  easing = ease.inOut,
  arc = 0,
): Promise<void> {
  const p0 = obj.position.clone();
  const q0 = obj.quaternion.clone();
  const k0 = obj.scale.x;
  return tween(ms, (t) => {
    obj.position.lerpVectors(p0, to.pos, t);
    obj.position.z += Math.sin(Math.PI * t) * arc;
    obj.quaternion.slerpQuaternions(q0, to.quat, t);
    obj.scale.setScalar(k0 + (to.k - k0) * t);
  }, easing);
}

function setInert(on: boolean): void {
  for (const el of document.querySelectorAll<HTMLElement>('main, .site-header, .site-footer')) el.inert = on;
}

async function pick(spine: Spine): Promise<void> {
  if (stage || !B || !A) return;
  const ui = document.querySelector<HTMLElement>('[data-tape-stage]');
  const veil = document.querySelector<HTMLElement>('[data-tape-veil]');
  const hit = ui?.querySelector<HTMLElement>('[data-tape-hit]');
  if (!ui || !veil || !hit) return;

  for (const s of page?.spines ?? []) s.target = 0;
  const t = spine.tape;
  const maps = { cover: coverTexture(t), back: backTexture(t), inlay: inlayTexture(t) };
  spine.model.print(maps);
  stage = {
    spine,
    euler: REST.clone(),
    busy: true,
    opened: false,
    maps,
    jcard: null,
    flying: null,
    ui,
    veil,
    hit,
  };

  ui.querySelector('[data-tape-name]')!.textContent = t.title;
  ui.querySelector<HTMLAnchorElement>('[data-tape-link]')!.href = t.href;
  hit.setAttribute('aria-label', `${t.title}: ${t.summary}. Arrow keys turn it over; Enter opens it.`);

  veil.hidden = false;
  ui.hidden = false;
  document.documentElement.classList.add('tape3d-staged');
  requestAnimationFrame(() => veil.classList.add('is-on'));
  setInert(true);

  spine.staged = true;
  spine.model.group.updateMatrixWorld(true);
  B.scene.attach(spine.model.group);
  const { pos, k } = stagePose();
  catcher.position.z = pos.z - 100;
  await travel(spine.model.group, { pos, quat: new THREE.Quaternion().setFromEuler(REST), k }, 800, ease.out, 120);
  hit.focus({ preventScroll: true });
  stage.busy = false;
}

function pose(): void {
  if (!stage) return;
  stage.spine.model.group.quaternion.setFromEuler(stage.euler);
}

async function putBack(): Promise<void> {
  if (!stage || stage.busy || stage.opened || !A) return;
  const s = stage;
  s.busy = true;
  s.veil.classList.remove('is-on');
  s.ui.classList.add('is-leaving');
  const { pos, k } = shelfPose(s.spine);
  await travel(s.spine.model.group, { pos, quat: SHELVED, k }, 600, ease.inOut, 80);
  A.scene.attach(s.spine.model.group);
  s.spine.staged = false;
  closeStage();
  s.spine.el.focus({ preventScroll: true });
}

function closeStage(): void {
  if (!stage) return;
  stage.ui.hidden = true;
  stage.ui.classList.remove('is-leaving');
  stage.veil.hidden = true;
  stage.veil.classList.remove('is-on', 'is-full');
  document.documentElement.classList.remove('tape3d-staged');
  setInert(false);
  stage = null;
  stageDirty = true;
  invalidate();
}

/** Whatever is left on the stage at a navigation goes. */
function clearStage(): void {
  if (!B) return;
  for (const child of [...B.scene.children]) {
    if (child === catcher || (child as THREE.Light).isLight) continue;
    child.removeFromParent();
  }
  stage?.jcard?.dispose();
  stage = null;
  document.documentElement.classList.remove('tape3d-staged');
  stageDirty = true;
}

async function open(): Promise<void> {
  if (!stage || stage.busy || stage.opened || !B || !A) return;
  const s = stage;
  s.busy = true;
  s.opened = true;
  const t = s.spine.tape;
  const model = s.spine.model;
  const remember = () => {
    try {
      sessionStorage.setItem(LOADED_KEY, t.slug);
    } catch {
      /* the tape is in all the same */
    }
  };

  if (reducedMotion()) {
    remember();
    navigate(t.href);
    return;
  }

  s.ui.classList.add('is-leaving');

  // Face on, then the lid swings open on the spine, toward the reader.
  await travel(model.group, { pos: model.group.position.clone(), quat: new THREE.Quaternion(), k: model.group.scale.x }, 420);
  await tween(700, (k) => {
    model.lid.rotation.y = -2.55 * k;
  }, ease.back);

  // The cassette lifts out and goes into the deck. The paper over the page
  // lifts with it, so the deck it is flying to can be seen.
  const deck = page?.deck;
  const slotEl = page?.deckEl?.querySelector('[data-deck-slot]');
  if (deck && slotEl && page) {
    const cassette = model.cassette.group;
    cassette.updateMatrixWorld(true);
    B.scene.attach(cassette);
    s.flying = cassette;
    s.veil.classList.remove('is-on');
    page.hideDeckTape = true;
    const slot = slotEl.getBoundingClientRect();
    const k = (slot.width * 0.9) / TAPE.W;
    const target = {
      pos: new THREE.Vector3(X(slot.left + slot.width / 2), Y(slot.top + slot.height / 2), 3.6 + (TAPE.T * k) / 2),
      quat: new THREE.Quaternion(),
      k,
    };
    // Lifted toward the reader first, then carried across.
    const lift = cassette.position.clone().add(new THREE.Vector3(0, 0, 60));
    await travel(cassette, { pos: lift, quat: cassette.quaternion.clone(), k: cassette.scale.x }, 300, ease.out);
    await travel(cassette, target, 900, ease.inOut, 220);
    cassette.removeFromParent();
    s.flying = null;
    page.hideDeckTape = false;
    loadTape({ slug: t.slug, title: t.title, bg: t.bg, ink: t.ink });
    enableKeys();
  }

  // The J-card comes out of the lid, turns to the reader, and opens like a
  // booklet; the inside spreads until it is the page.
  const card = buildJCard(s.maps.cover, s.maps.inlay);
  s.jcard = card;
  const coverMesh = model.cover;
  coverMesh.updateMatrixWorld(true);
  coverMesh.matrixWorld.decompose(card.group.position, card.group.quaternion, card.group.scale);
  B.scene.add(card.group);
  model.lid.children.forEach((child, i) => {
    if (i > 0) child.visible = false;
  });

  const k2 = (vh * 0.62) / CASE.H;
  s.veil.classList.add('is-on');
  await Promise.all([
    travel(card.group, { pos: new THREE.Vector3((CASE.W * k2) / 2, 0, 200), quat: new THREE.Quaternion(), k: k2 }, 800, ease.inOut, 140),
    travel(model.group, { pos: new THREE.Vector3(0, -vh * 0.9, -200), quat: model.group.quaternion.clone(), k: model.group.scale.x * 0.8 }, 700, ease.in),
  ]);
  await tween(800, (k) => {
    card.fold.rotation.y = -Math.PI * k;
  }, ease.inOut);
  s.veil.classList.add('is-full');
  await travel(card.group, { pos: new THREE.Vector3(0, 0, camera.position.z * 0.55), quat: new THREE.Quaternion(), k: k2 * 2.6 }, 650, ease.in);

  remember();
  navigate(t.href);
}

// ——— Stage input ———

function wireStage(): void {
  const ui = document.querySelector<HTMLElement>('[data-tape-stage]');
  if (!ui || ui.dataset.wired) return;
  ui.dataset.wired = '';
  const hit = ui.querySelector<HTMLElement>('[data-tape-hit]')!;
  const ray = new THREE.Raycaster();

  let drag: { id: number; x: number; y: number; moved: number; from: THREE.Euler } | null = null;
  hit.addEventListener('pointerdown', (e) => {
    if (!stage || stage.busy) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, from: stage.euler.clone() };
    hit.setPointerCapture(e.pointerId);
    hit.classList.add('is-dragging');
  });
  hit.addEventListener('pointermove', (e) => {
    if (!drag || !stage || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    stage.euler.set(
      THREE.MathUtils.clamp(drag.from.x + dy * 0.008, -1.4, 1.4),
      drag.from.y + dx * 0.008,
      0,
    );
    pose();
  });
  const release = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const pressed = drag.moved < 6 && e.type === 'pointerup';
    drag = null;
    hit.classList.remove('is-dragging');
    if (!pressed || !stage) return;
    // A press on the case opens it; a press on the paper around it puts it back.
    ray.setFromCamera(
      new THREE.Vector2((e.clientX / vw) * 2 - 1, -(e.clientY / vh) * 2 + 1),
      camera,
    );
    if (ray.intersectObject(stage.spine.model.group, true).length) void open();
    else void putBack();
  };
  hit.addEventListener('pointerup', release);
  hit.addEventListener('pointercancel', release);

  hit.addEventListener('keydown', (e) => {
    if (!stage || stage.busy) return;
    const step = 0.26;
    const turns: Record<string, () => void> = {
      ArrowLeft: () => (stage!.euler.y -= step),
      ArrowRight: () => (stage!.euler.y += step),
      ArrowUp: () => (stage!.euler.x = Math.max(-1.4, stage!.euler.x - step)),
      ArrowDown: () => (stage!.euler.x = Math.min(1.4, stage!.euler.x + step)),
    };
    if (turns[e.key]) {
      e.preventDefault();
      turns[e.key]();
      pose();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      void open();
    }
  });

  ui.querySelector('[data-tape-open]')?.addEventListener('click', () => void open());
  ui.querySelector('[data-tape-close]')?.addEventListener('click', () => void putBack());
  ui.querySelector('[data-tape-link]')?.addEventListener('click', () => {
    if (!stage) return;
    try {
      sessionStorage.setItem(LOADED_KEY, stage.spine.tape.slug);
    } catch {
      /* fine */
    }
  });
  ui.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      void putBack();
    }
  });
  // Focus stays on the stage while it is up.
  ui.addEventListener('focusout', (e) => {
    if (stage && !ui.contains(e.relatedTarget as Node | null)) hit.focus({ preventScroll: true });
  });
}

// ——— Lifecycle ———

let listening = false;

/**
 * Draw this page's rack and deck. Resolves false where there is no WebGL,
 * and the page stays as its flat CSS.
 */
export async function initTape3d(): Promise<boolean> {
  if (!document.querySelector('.home-rack, [data-deck]')) return false;
  if (!ensureLayers()) return false;
  await fontsReady();
  buildPage();
  wireStage();
  if (!listening) {
    listening = true;
    document.addEventListener('astro:before-swap', () => {
      teardownPage();
      clearStage();
      if (A && B) {
        A.renderer.render(A.scene, camera);
        B.renderer.render(B.scene, camera);
      }
    });
    // Built straight after the swap rather than at page-load, so the frame
    // the transition fades in to already has the deck in it.
    document.addEventListener('astro:after-swap', () => {
      if (!A) return;
      buildPage();
      wireStage();
      if (page && A) {
        if (innerWidth !== vw || innerHeight !== vh) resize(innerWidth, innerHeight);
        syncRack(page);
        syncDeck(page, 0);
        A.renderer.render(A.scene, camera);
      }
    });
  }
  return Boolean(page);
}
