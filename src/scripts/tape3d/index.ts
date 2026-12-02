/**
 * The rack in real 3D.
 *
 * The page keeps its HTML: the rack is still a grid of links, and CSS still
 * decides where everything is. This draws a model over it, read from where
 * each element is on screen every frame — the wooden organiser over
 * `.home-rack`, a cassette case behind every spine — and the HTML goes clear
 * on top, so a click, a tab, a filter and a screen reader all land on the same
 * things they always did. One CSS pixel is one unit at the screen's plane.
 *
 * Two layers. The rack is drawn behind the page; a case taken off the shelf
 * moves to a second canvas above a sheet of paper laid over everything else,
 * where it can be turned over and opened, and its J-card unfolds into the
 * project page.
 *
 * A project page holds one case, at the head of its rail, over the
 * `[data-project-case]` box: the same case, turned by hand and opened there.
 *
 * Without WebGL none of this starts, and the page is the flat CSS version:
 * the same rack, the spines plain links, the splash in the rail.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { navigate } from 'astro:transitions/client';
import {
  CASE,
  buildCase,
  buildJCard,
  buildRack,
  buildRoom,
  fit,
  type CaseModel,
  type JCardModel,
  type RackModel,
  type RoomModel,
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
  roomEl: HTMLElement | null;
  floorEl: HTMLElement | null;
  room: RoomModel | null;
  spines: Spine[];
  rail: number;
  cols: number[];
  gap: number;
  held: Held | null;
  off: (() => void)[];
}

/** The case in a project page's rail: in the hand rather than on a shelf. */
interface Held {
  el: HTMLElement;
  model: CaseModel;
  shadow: THREE.Mesh;
  euler: THREE.Euler;
  open: boolean;
}

/** How the rail's case rests: turned a little, so it reads as a box. */
const HELD_REST = new THREE.Euler(-0.16, 0.42, 0);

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
  const caseEl = document.querySelector<HTMLElement>('[data-project-case]');
  if (!rackEl && !caseEl) return;

  const p: Page = {
    body,
    rackEl,
    gridEl,
    rack: null,
    roomEl: document.querySelector<HTMLElement>('[data-room]'),
    floorEl: document.querySelector<HTMLElement>('[data-room-floor]'),
    room: null,
    spines: [],
    rail: 8,
    cols: [],
    gap: 0,
    held: null,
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

  if (p.roomEl && p.floorEl) {
    const cs = getComputedStyle(p.roomEl);
    p.room = buildRoom({
      wall: cs.getPropertyValue('--wall').trim() || '#dfe5e8',
      baseboard: cs.getPropertyValue('--baseboard').trim() || '#f4f6f7',
    });
    A.scene.add(p.room.group);
  }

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

  if (caseEl) p.held = holdCase(caseEl, on);

  const ro = new ResizeObserver(() => measure(p));
  ro.observe(document.body);
  if (rackEl) ro.observe(rackEl);
  if (p.roomEl) ro.observe(p.roomEl);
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
  if (page.room) {
    page.room.group.removeFromParent();
    page.room.dispose();
  }
  if (page.held) {
    page.held.model.group.removeFromParent();
    page.held.shadow.removeFromParent();
    page.held.model.dispose();
  }
  page.off.forEach((f) => f());
  page = null;
  clearStage();
  invalidate();
}

/**
 * The rail's case: printed all round, since every side of it can be seen, and
 * answering the pointer and the keys itself — drag or arrows turn it, a press
 * or Enter opens and closes the lid on the tape inside.
 */
function holdCase(
  el: HTMLElement,
  on: <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void) => void,
): Held | null {
  if (!A) return null;
  const tape = JSON.parse(el.dataset.tape ?? 'null') as Tape | null;
  if (!tape) return null;
  const model = buildCase(spineTexture(tape), tape);
  model.print({ cover: coverTexture(tape, invalidate), back: backTexture(tape), inlay: inlayTexture(tape) });
  // The page under it takes its shadow: a catcher the size of the box,
  // behind the case, that draws nothing but the shadow.
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.16 }));
  shadow.receiveShadow = true;
  A.scene.add(model.group, shadow);
  const held: Held = { el, model, shadow, euler: HELD_REST.clone(), open: false };

  const toggle = () => {
    held.open = !held.open;
    el.setAttribute('aria-pressed', String(held.open));
    const from = model.lid.rotation.y;
    const to = held.open ? -2.2 : 0;
    void tween(held.open ? 700 : 450, (k) => {
      model.lid.rotation.y = from + (to - from) * k;
    }, held.open ? ease.back : ease.inOut);
  };

  let drag: { id: number; x: number; y: number; moved: number; from: THREE.Euler } | null = null;
  on(el, 'pointerdown', (e) => {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, from: held.euler.clone() };
    el.setPointerCapture(e.pointerId);
    el.classList.add('is-dragging');
  });
  on(el, 'pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    held.euler.set(
      THREE.MathUtils.clamp(drag.from.x + dy * 0.01, -1.4, 1.4),
      drag.from.y + dx * 0.01,
      0,
    );
    invalidate();
  });
  const release = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const pressed = drag.moved < 6 && e.type === 'pointerup';
    drag = null;
    el.classList.remove('is-dragging');
    if (pressed) toggle();
  };
  on(el, 'pointerup', release);
  on(el, 'pointercancel', release);
  on(el, 'keydown', (e) => {
    const step = 0.26;
    const turns: Record<string, () => void> = {
      ArrowLeft: () => (held.euler.y -= step),
      ArrowRight: () => (held.euler.y += step),
      ArrowUp: () => (held.euler.x = Math.max(-1.4, held.euler.x - step)),
      ArrowDown: () => (held.euler.x = Math.min(1.4, held.euler.x + step)),
    };
    if (turns[e.key]) {
      e.preventDefault();
      turns[e.key]();
      invalidate();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggle();
    }
  });
  return held;
}

// ——— Each frame ———

const heldBox = new THREE.Box3();

function syncHeld(p: Page): void {
  const held = p.held;
  if (!held) return;
  const box = held.el.getBoundingClientRect();
  const near = box.width > 0 && box.bottom > -200 && box.top < vh + 200;
  held.model.group.visible = held.shadow.visible = near;
  if (!near) return;
  const k = (box.height * 0.8) / CASE.H;
  const cx = X(box.left + box.width / 2);
  const cy = Y(box.top + box.height / 2);
  const g = held.model.group;
  g.position.set(cx, cy, -CASE.W * k * 0.5);
  g.quaternion.setFromEuler(held.euler);
  g.scale.setScalar(k);
  // Open, or turned, it can be wider than its box: measure it as posed, then
  // scale it to fit the box's width and centre it there, so the open lid
  // never swings off the side of the rail.
  g.updateMatrixWorld(true);
  heldBox.setFromObject(g);
  const fit = Math.min(1, (box.width * 0.96) / Math.max(heldBox.max.x - heldBox.min.x, 1));
  const off = (heldBox.min.x + heldBox.max.x) / 2 - cx;
  g.scale.setScalar(k * fit);
  g.position.x = cx - off * fit;
  held.shadow.position.set(cx, cy, -CASE.W * k * 1.1);
  held.shadow.scale.set(box.width * 1.6, box.height * 1.4, 1);
}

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
  syncRoom(p, -D - 8);
  return moving;
}

/** A page point pushed back to depth `z`, still on the same pixel. */
function back(px: number, py: number, z: number): [number, number] {
  const s = (camera.position.z - z) / camera.position.z;
  return [X(px) * s, Y(py) * s];
}

/**
 * The room, over its boxes. The wall stands flush behind the rack; its edges
 * are pushed back with it, so it still covers exactly the band of the page it
 * paints. The floor runs from the foot of the wall out to the page itself,
 * its front edge on the band's bottom: a plane that tilts as the page
 * scrolls, which is what a floor seen from a moving eye does.
 */
function syncRoom(p: Page, wallZ: number): void {
  const { roomEl, floorEl, room } = p;
  if (!roomEl || !floorEl || !room) return;
  const r = roomEl.getBoundingClientRect();
  const f = floorEl.getBoundingClientRect();
  const near = r.bottom > -300 && r.top < vh + 300;
  room.group.visible = near;
  if (!near) return;
  // A little past the window's sides, so no edge shows as the page turns.
  const left = r.left - 40;
  const right = r.right + 40;

  const [wl, wt] = back(left, r.top, wallZ);
  const [wr, wb] = back(right, f.top, wallZ);
  room.wall.position.set((wl + wr) / 2, (wt + wb) / 2, wallZ);
  room.wall.scale.set(wr - wl, wt - wb, 1);

  // The baseboard along the join, standing out of the wall.
  const s = (camera.position.z - wallZ) / camera.position.z;
  const bh = 16 * s;
  fit(room.baseboard, (wl + wr) / 2, wb + bh / 2, wr - wl, bh, wallZ + 10, 10);

  const pos = room.floor.geometry.getAttribute('position') as THREE.BufferAttribute;
  pos.setXYZ(0, wl, wb, wallZ);
  pos.setXYZ(1, wr, wb, wallZ);
  pos.setXYZ(2, X(left), Y(f.bottom), 0);
  pos.setXYZ(3, X(right), Y(f.bottom), 0);
  pos.needsUpdate = true;
  room.floor.geometry.computeVertexNormals();
  room.floor.geometry.computeBoundingSphere();
  // A board about a thousand pixels long, whatever the window.
  const map = (room.floor.material as THREE.MeshStandardMaterial).map!;
  map.repeat.set((right - left) / 1000, 1);
}

function loop(): void {
  requestAnimationFrame(loop);
  if (!A || !B) return;
  if (!dirty && !tweening() && !busyFrames && !stage) return;
  dirty = false;
  if (innerWidth !== vw || innerHeight !== vh) resize(innerWidth, innerHeight);

  let moving = false;
  if (page) {
    moving = syncRack(page);
    syncHeld(page);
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
  if (reducedMotion()) {
    navigate(t.href);
    return;
  }

  s.ui.classList.add('is-leaving');

  // Face on, then the lid swings open on the spine, toward the reader.
  await travel(model.group, { pos: model.group.position.clone(), quat: new THREE.Quaternion(), k: model.group.scale.x }, 420);
  await tween(700, (k) => {
    model.lid.rotation.y = -2.55 * k;
  }, ease.back);
  // A beat with it open, the tape in its tray, before the card comes out.
  await wait(350);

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
 * Draw this page's rack, or its case. Resolves false where there is no WebGL,
 * and the page stays as its flat CSS.
 */
export async function initTape3d(): Promise<boolean> {
  if (!document.querySelector('.home-rack, [data-project-case]')) return false;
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
    // the transition fades in to already has the rack in it.
    document.addEventListener('astro:after-swap', () => {
      if (!A) return;
      buildPage();
      wireStage();
      if (page && A) {
        if (innerWidth !== vw || innerHeight !== vh) resize(innerWidth, innerHeight);
        syncRack(page);
        syncHeld(page);
        A.renderer.render(A.scene, camera);
      }
    });
  }
  return Boolean(page);
}
