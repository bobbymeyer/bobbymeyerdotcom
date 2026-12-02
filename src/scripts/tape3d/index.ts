/**
 * The rack in real 3D.
 *
 * The index is a room: a wall with the organiser hung on it, seen from ten
 * feet back and off to one side, drawn into the `[data-room]` box with its
 * own camera. Pointing at a case draws it out and names it; pressing it takes
 * it down. The page keeps its HTML: the rack is still a list of links,
 * clipped out of sight but there for the keyboard, the filter and a screen
 * reader, and tabbing to one draws its case out the same way.
 *
 * Two layers. The room is drawn on a canvas behind the page; a case taken
 * down moves to a second canvas above a sheet of paper laid over everything
 * else, arriving at the pixel it left, where it can be turned over and
 * opened, and its J-card unfolds into the project page. The stage is drawn
 * with one CSS pixel to one unit at the screen's plane.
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
  buildShelf,
  SHELF,
  type CaseModel,
  type JCardModel,
  type ShelfModel,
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
  /** Its place on the shelf, in order among the spines the filter leaves. */
  slot: number;
  pull: number;
  target: number;
  staged: boolean;
}

/**
 * The index's room: a wall with the rack hung on it, seen from across the
 * room. Its own scene and camera, drawn into the box of `[data-room]` on the
 * page's canvas.
 */
interface Room {
  el: HTMLElement;
  caption: HTMLElement | null;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  light: THREE.DirectionalLight;
  shelf: ShelfModel;
  wall: THREE.Mesh;
  hover: Spine | null;
  focus: Spine | null;
}

interface Page {
  body: HTMLElement;
  room: Room | null;
  spines: Spine[];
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

/** Where the rack hangs: its back's centre, against the wall, at eye level-ish. */
const HANG = new THREE.Vector3(0, 1500, 0);
/** Where the reader stands: ten feet back, off to the right, a head above it. */
const EYE = { distance: 3050, yaw: THREE.MathUtils.degToRad(24), rise: 140 };

function buildRoom(el: HTMLElement, cols: number, rows: number): Room {
  const scene = new THREE.Scene();
  scene.environment = A!.scene.environment;
  scene.environmentIntensity = 0.2;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfd3d6, 1.15));
  // A window to the upper left, in front of the wall.
  const light = new THREE.DirectionalLight(0xffffff, 2.2);
  light.position.set(HANG.x - 900, HANG.y + 1700, 2300);
  light.target.position.copy(HANG);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.bias = -0.0003;
  light.shadow.normalBias = 0.6;
  light.shadow.radius = 5;
  const sc = light.shadow.camera;
  sc.left = sc.bottom = -700;
  sc.right = sc.top = 700;
  sc.near = 500;
  sc.far = 6000;
  scene.add(light, light.target);

  const wallColor = getComputedStyle(el).getPropertyValue('--wall').trim() || '#e4e8ea';
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(12000, 6000),
    new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.95 }),
  );
  wall.position.set(0, 1500, 0);
  wall.receiveShadow = true;
  scene.add(wall);

  const shelf = buildShelf(cols, rows);
  shelf.group.position.copy(HANG);
  scene.add(shelf.group);

  const cam = new THREE.PerspectiveCamera(20, 1, 200, 20000);
  return { el, caption: el.querySelector('[data-room-caption]'), scene, cam, light, shelf, wall, hover: null, focus: null };
}

/** Put every spine the filter leaves in the next slot, in order. */
function reslot(p: Page): void {
  let i = 0;
  for (const s of p.spines) {
    s.slot = s.el.closest('[hidden]') ? -1 : i++;
    if (s.slot < 0) s.target = s.pull = 0;
  }
  invalidate();
}

function buildPage(): void {
  if (!A) return;
  const body = document.body;
  if (page?.body === body) return;
  teardownPage();

  const roomEl = document.querySelector<HTMLElement>('[data-room]');
  const gridEl = document.querySelector<HTMLElement>('[data-project-grid]');
  const caseEl = document.querySelector<HTMLElement>('[data-project-case]');
  if (!(roomEl && gridEl) && !caseEl) return;

  const p: Page = { body, room: null, spines: [], held: null, off: [] };
  page = p;

  const on = <K extends keyof HTMLElementEventMap>(
    el: HTMLElement,
    type: K,
    fn: (e: HTMLElementEventMap[K]) => void,
  ) => {
    el.addEventListener(type, fn);
    p.off.push(() => el.removeEventListener(type, fn));
  };

  if (roomEl && gridEl) {
    const items = [...gridEl.querySelectorAll<HTMLElement>('.home-item')];
    // Two across and as many rows as it takes, and a row to spare: a small
    // organiser, taller than it is wide once it has a dozen tapes in it.
    const cols = 2;
    const rows = Math.max(Math.ceil(items.length / cols) + 1, 6);
    const room = buildRoom(roomEl, cols, rows);
    p.room = room;
    for (const el of items) {
      const tape = JSON.parse(el.dataset.tape ?? 'null') as Tape | null;
      if (!tape) continue;
      const model = buildCase(spineTexture(tape), tape);
      room.scene.add(model.group);
      const spine: Spine = { el, tape, model, slot: -1, pull: 0, target: 0, staged: false };
      p.spines.push(spine);
      // Tabbing to a spine's link draws its case part way out and names it.
      on(el, 'focus', () => {
        room.focus = spine;
        point(room);
      });
      on(el, 'blur', () => {
        if (room.focus === spine) room.focus = null;
        point(room);
      });
    }
    reslot(p);

    // Pointing at a case draws it part way out and names it; pressing it
    // takes it down. Found by casting a ray into the room.
    const ray = new THREE.Raycaster();
    const under = (e: MouseEvent): Spine | null => {
      const r = roomEl.getBoundingClientRect();
      ray.setFromCamera(
        new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1),
        room.cam,
      );
      const live = p.spines.filter((s) => s.slot >= 0 && !s.staged);
      const hit = ray.intersectObjects(live.map((s) => s.model.group), true)[0];
      if (!hit) return null;
      return live.find((s) => s.model.group === hit.object || s.model.group.getObjectById(hit.object.id)) ?? null;
    };
    on(roomEl, 'pointermove', (e) => {
      if (e.pointerType !== 'mouse' || stage) return;
      const s = under(e);
      if (s === room.hover) return;
      room.hover = s;
      roomEl.style.cursor = s ? 'pointer' : '';
      point(room);
    });
    on(roomEl, 'pointerleave', () => {
      room.hover = null;
      roomEl.style.cursor = '';
      point(room);
    });
    on(roomEl, 'click', (e) => {
      if ((e.target as Element).closest('.home-item')) return;
      const s = under(e);
      if (s) void pick(s);
    });

    // A spine's link, pressed from the keyboard, takes its case down too,
    // unless the reader asked for the link itself: a new tab, a new window.
    on(gridEl, 'click', (event) => {
      const item = (event.target as Element).closest<HTMLElement>('.home-item');
      if (!item || event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const spine = p.spines.find((s) => s.el === item);
      if (!spine) return;
      event.preventDefault();
      void pick(spine);
    });
    const hidden = new MutationObserver(() => reslot(p));
    hidden.observe(gridEl, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    p.off.push(() => hidden.disconnect());
  }

  if (caseEl) p.held = holdCase(caseEl, on);

  const ro = new ResizeObserver(invalidate);
  ro.observe(document.body);
  if (roomEl) ro.observe(roomEl);
  p.off.push(() => ro.disconnect());

  document.documentElement.classList.add('tape3d');
  invalidate();
}

/** The case pointed at, or tabbed to, comes part way out, and is named. */
function point(room: Room): void {
  const lit = room.hover ?? room.focus;
  for (const s of page?.spines ?? []) s.target = s === lit ? CASE.W * 0.3 : 0;
  if (room.caption) room.caption.textContent = lit ? lit.tape.title : '';
  invalidate();
}

function teardownPage(): void {
  if (!page || !A) return;
  for (const s of page.spines) {
    s.model.group.removeFromParent();
    s.model.dispose();
  }
  if (page.room) {
    page.room.shelf.dispose();
    page.room.wall.geometry.dispose();
    (page.room.wall.material as THREE.Material).dispose();
    page.room.light.dispose();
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

/**
 * The room, each frame: the camera framed on the rack for the box it is drawn
 * in, and each case in its slot, drawn out as far as it has got. Returns
 * whether anything is still moving.
 */
function syncRoom(p: Page): boolean {
  const room = p.room;
  if (!room) return false;
  const r = room.el.getBoundingClientRect();
  if (r.width === 0 || r.bottom < 0 || r.top > vh) return false;

  // Ten feet back and off to one side, the lens long enough that the rack
  // fills about half the box across, or most of it on a narrow one.
  const { cam, shelf } = room;
  const aspect = r.width / r.height;
  const across = aspect > 1 ? 0.52 : 0.84;
  const half = Math.max(shelf.height / 2 / 0.62, shelf.width / 2 / across / aspect);
  cam.aspect = aspect;
  cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half / EYE.distance));
  const target = HANG.clone().add(new THREE.Vector3(0, 0, SHELF.DEPTH / 2));
  cam.position.set(
    target.x + Math.sin(EYE.yaw) * EYE.distance,
    target.y + EYE.rise,
    target.z + Math.cos(EYE.yaw) * EYE.distance,
  );
  cam.lookAt(target);
  cam.updateProjectionMatrix();

  let moving = false;
  for (const s of p.spines) {
    if (s.staged) continue;
    const g = s.model.group;
    g.visible = s.slot >= 0;
    if (!g.visible) continue;
    const d = s.target - s.pull;
    if (Math.abs(d) > 0.05) {
      s.pull += d * 0.2;
      moving = true;
    } else s.pull = s.target;
    g.position.copy(shelf.slot(s.slot)).add(HANG);
    g.position.z += s.pull;
    g.quaternion.copy(SHELVED);
    g.scale.setScalar(1);
  }
  return moving;
}

/** Draw the room into its box on the page's canvas. */
function drawRoom(room: Room): void {
  const r = room.el.getBoundingClientRect();
  if (r.width === 0 || r.bottom < 0 || r.top > vh) return;
  const gl = A!.renderer;
  const y = vh - r.bottom;
  gl.setViewport(r.left, y, r.width, r.height);
  gl.setScissor(r.left, y, r.width, r.height);
  gl.setScissorTest(true);
  gl.render(room.scene, room.cam);
  gl.setScissorTest(false);
  gl.setViewport(0, 0, vw, vh);
}

/**
 * Where something in the room appears on the page, as a pose on the stage:
 * the same pixel, the same apparent size, and turned as the reader sees it.
 */
function roomToStage(room: Room, pos: THREE.Vector3, quat: THREE.Quaternion, scale: number) {
  const r = room.el.getBoundingClientRect();
  const ndc = pos.clone().project(room.cam);
  const depth = -pos.clone().applyMatrix4(room.cam.matrixWorldInverse).z;
  const perUnit = r.height / (2 * depth * Math.tan(THREE.MathUtils.degToRad(room.cam.fov / 2)));
  return {
    pos: new THREE.Vector3(
      X(r.left + ((ndc.x + 1) / 2) * r.width),
      Y(r.top + ((1 - ndc.y) / 2) * r.height),
      0,
    ),
    quat: room.cam.quaternion.clone().invert().multiply(quat),
    k: scale * perUnit,
  };
}

function loop(): void {
  requestAnimationFrame(loop);
  if (!A || !B) return;
  if (!dirty && !tweening() && !busyFrames && !stage) return;
  dirty = false;
  if (innerWidth !== vw || innerHeight !== vh) resize(innerWidth, innerHeight);

  let moving = false;
  if (page) {
    moving = syncRoom(page);
    syncHeld(page);
  }
  busyFrames = moving ? 2 : Math.max(0, busyFrames - 1);
  A.renderer.render(A.scene, camera);
  if (page?.room) drawRoom(page.room);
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

/** Where a case on the shelf appears, as a pose on the stage. */
function shelfPose(spine: Spine) {
  const room = page!.room!;
  const pos = room.shelf.slot(Math.max(spine.slot, 0)).add(HANG);
  return roomToStage(room, pos, SHELVED, 1);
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

  // Off the shelf and onto the stage, at the same pixel and size it had in
  // the room, so the move between the two scenes does not show.
  spine.staged = true;
  const g = spine.model.group;
  const from = roomToStage(page!.room!, g.position.clone(), g.quaternion.clone(), g.scale.x);
  B.scene.add(g);
  g.position.copy(from.pos);
  g.quaternion.copy(from.quat);
  g.scale.setScalar(from.k);
  if (page?.room) {
    page.room.hover = page.room.focus = null;
    page.room.el.style.cursor = '';
    point(page.room);
  }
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
  const home = shelfPose(s.spine);
  await travel(s.spine.model.group, home, 600, ease.inOut, 80);
  page?.room?.scene.add(s.spine.model.group);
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
  if (!document.querySelector('[data-room], [data-project-case]')) return false;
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
        syncRoom(page);
        syncHeld(page);
        A.renderer.render(A.scene, camera);
        if (page.room) drawRoom(page.room);
      }
    });
  }
  return Boolean(page);
}
