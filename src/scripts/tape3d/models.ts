/**
 * The things in the scene, built from boxes and planes in millimetres — the
 * case and the cassette at their real sizes — and scaled to the page by
 * whoever places them.
 *
 * The rack is not drawn to a size of its own: it is built from unit pieces
 * and stretched each frame over the HTML it skins, so the page's layout is
 * the model's layout.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { labelTexture, reelTexture, woodTexture } from './textures';

/** A Norelco case, upright: 70 wide, 110 tall, 17 deep. */
export const CASE = { W: 70, H: 110, D: 17, LID: 3 } as const;
/** A compact cassette, lying flat: 100 by 63, a few millimetres proud. */
export const TAPE = { W: 100, H: 63, T: 4 } as const;

const shade = (o: THREE.Object3D) =>
  o.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });

// Shared materials. Plastic is pale and glossy so the room reflects in it.
const plastic = new THREE.MeshStandardMaterial({ color: 0xd5dade, roughness: 0.22, metalness: 0 });
const trayMat = new THREE.MeshStandardMaterial({ color: 0xeceff1, roughness: 0.55 });
const paperMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
const shellMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5 });
const windowMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.6 });

/** Printed paper behind clear plastic: the print, with a gloss over it. */
const printed = (map: THREE.Texture | null) =>
  new THREE.MeshStandardMaterial({ map, color: 0xffffff, roughness: 0.3 });

// ——— The cassette ———

export interface CassetteModel {
  group: THREE.Group;
  reels: THREE.Mesh[];
  setLabel(t: { title: string; bg: string; ink: string }): void;
  dispose(): void;
}

export function buildCassette(label?: { title: string; bg: string; ink: string }): CassetteModel {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(TAPE.W, TAPE.H, TAPE.T, 2, 1.4), shellMat);
  group.add(body);

  const labelMat = printed(null);
  const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(88, 40), labelMat);
  labelMesh.position.set(0, 7, TAPE.T / 2 + 0.05);
  group.add(labelMesh);

  // The reels sit where the label's window is cut: 22 of 40 from its top.
  const reelGeo = new THREE.CircleGeometry(7.6, 36);
  const reelMat = new THREE.MeshStandardMaterial({ map: reelTexture(), roughness: 0.5 });
  const reels = [-17, 17].map((x) => {
    const r = new THREE.Mesh(reelGeo, reelMat);
    r.position.set(x, 5, TAPE.T / 2 + 0.12);
    group.add(r);
    return r;
  });

  // Where the head reads the tape: the trapezoid along the bottom edge.
  const shape = new THREE.Shape();
  shape.moveTo(-30, -TAPE.H / 2 + 1);
  shape.lineTo(30, -TAPE.H / 2 + 1);
  shape.lineTo(25, -TAPE.H / 2 + 11);
  shape.lineTo(-25, -TAPE.H / 2 + 11);
  shape.closePath();
  const foot = new THREE.Mesh(new THREE.ShapeGeometry(shape), windowMat);
  foot.position.z = TAPE.T / 2 + 0.05;
  group.add(foot);

  shade(group);

  let tex: THREE.Texture | null = null;
  const setLabel = (t: { title: string; bg: string; ink: string }) => {
    tex?.dispose();
    tex = labelTexture(t);
    labelMat.map = tex;
    labelMat.needsUpdate = true;
  };
  if (label) setLabel(label);

  return {
    group,
    reels,
    setLabel,
    dispose() {
      tex?.dispose();
      labelMat.dispose();
      body.geometry.dispose();
      labelMesh.geometry.dispose();
      foot.geometry.dispose();
    },
  };
}

// ——— The case ———

export interface CaseModel {
  group: THREE.Group;
  /** Hinged on the spine: rotate on y to open, negative swings toward you. */
  lid: THREE.Group;
  cover: THREE.Mesh;
  cassette: CassetteModel;
  /** Print the faces that only show once the case is in a reader's hand. */
  print(maps: { cover: THREE.Texture; back: THREE.Texture; inlay: THREE.Texture }): void;
  dispose(): void;
}

const caseGeo = {
  base: new THREE.BoxGeometry(CASE.W, CASE.H, CASE.D - CASE.LID - 3),
  lid: new THREE.BoxGeometry(CASE.W, CASE.H, CASE.LID),
  rimX: new THREE.BoxGeometry(1.6, CASE.H, 3),
  rimY: new THREE.BoxGeometry(CASE.W, 1.6, 3),
  face: new THREE.PlaneGeometry(CASE.W - 1, CASE.H - 1),
  // The spine's print: laid out landscape, then stood on the case's left
  // face so it reads left to right with the case on its side.
  spine: new THREE.PlaneGeometry(CASE.H - 0.6, CASE.D - 0.6)
    .rotateZ(-Math.PI / 2)
    .rotateY(-Math.PI / 2),
};

export function buildCase(spine: THREE.Texture, label: { title: string; bg: string; ink: string }): CaseModel {
  const group = new THREE.Group();
  const baseDepth = CASE.D - CASE.LID - 3;
  // The base runs from the back to the tray floor; materials per face are
  // +x, -x, +y, -y, +z (the tray floor), -z.
  const base = new THREE.Mesh(caseGeo.base, [plastic, plastic, plastic, plastic, trayMat, plastic]);
  base.position.z = -CASE.D / 2 + baseDepth / 2;
  group.add(base);

  // The rim round the tray, the height of the cassette lying in it.
  const floor = -CASE.D / 2 + baseDepth;
  for (const [geo, x, y] of [
    [caseGeo.rimX, -CASE.W / 2 + 0.8, 0],
    [caseGeo.rimX, CASE.W / 2 - 0.8, 0],
    [caseGeo.rimY, 0, CASE.H / 2 - 0.8],
    [caseGeo.rimY, 0, -CASE.H / 2 + 0.8],
  ] as const) {
    const rim = new THREE.Mesh(geo, plastic);
    rim.position.set(x, y, floor + 1.5);
    group.add(rim);
  }

  const spineMat = printed(spine);
  spineMat.roughness = 0.5;
  const spineMesh = new THREE.Mesh(caseGeo.spine, spineMat);
  spineMesh.position.x = -CASE.W / 2 - 0.05;
  group.add(spineMesh);

  const backMat = printed(null);
  backMat.color.set(0xffffff);
  const back = new THREE.Mesh(caseGeo.face, backMat);
  back.rotation.y = Math.PI;
  back.position.z = -CASE.D / 2 - 0.05;
  group.add(back);

  // The cassette, stood on its end to fit the case.
  const cassette = buildCassette(label);
  cassette.group.rotation.z = Math.PI / 2;
  cassette.group.position.z = floor + TAPE.T / 2;
  group.add(cassette.group);

  // The lid, pivoting on the spine's edge at the front of the case.
  const lid = new THREE.Group();
  lid.position.set(-CASE.W / 2, 0, CASE.D / 2 - CASE.LID / 2);
  const lidBox = new THREE.Mesh(caseGeo.lid, plastic);
  lidBox.position.x = CASE.W / 2;
  lid.add(lidBox);
  const coverMat = printed(null);
  coverMat.color.set(label.bg);
  const cover = new THREE.Mesh(caseGeo.face, coverMat);
  cover.position.set(CASE.W / 2, 0, CASE.LID / 2 + 0.05);
  lid.add(cover);
  const inlayMat = printed(null);
  const inlay = new THREE.Mesh(caseGeo.face, inlayMat);
  inlay.rotation.y = Math.PI;
  inlay.position.set(CASE.W / 2, 0, -CASE.LID / 2 - 0.05);
  lid.add(inlay);
  group.add(lid);

  shade(group);

  const owned: THREE.Texture[] = [];
  return {
    group,
    lid,
    cover,
    cassette,
    print({ cover: c, back: b, inlay: i }) {
      owned.push(c, b, i);
      coverMat.map = c;
      coverMat.color.set(0xffffff);
      backMat.map = b;
      inlayMat.map = i;
      coverMat.needsUpdate = backMat.needsUpdate = inlayMat.needsUpdate = true;
    },
    dispose() {
      owned.forEach((t) => t.dispose());
      spine.dispose();
      (spineMesh.material as THREE.Material).dispose();
      coverMat.dispose();
      backMat.dispose();
      inlayMat.dispose();
      cassette.dispose();
    },
  };
}

// ——— The J-card, out of its case ———

export interface JCardModel {
  group: THREE.Group;
  /** The cover, hinged on its left edge; -π lays it open. */
  fold: THREE.Group;
  dispose(): void;
}

export function buildJCard(cover: THREE.Texture, inlay: THREE.Texture): JCardModel {
  const group = new THREE.Group();
  const page = new THREE.Mesh(caseGeo.face, new THREE.MeshStandardMaterial({ map: inlay, roughness: 0.85 }));
  group.add(page);
  const fold = new THREE.Group();
  fold.position.set(-CASE.W / 2, 0, 0.4);
  const front = new THREE.Mesh(caseGeo.face, new THREE.MeshStandardMaterial({ map: cover, roughness: 0.6 }));
  front.position.x = CASE.W / 2;
  const behind = new THREE.Mesh(caseGeo.face, paperMat);
  behind.rotation.y = Math.PI;
  behind.position.x = CASE.W / 2;
  fold.add(front, behind);
  group.add(fold);
  shade(group);
  return {
    group,
    fold,
    dispose() {
      (page.material as THREE.Material).dispose();
      (front.material as THREE.Material).dispose();
    },
  };
}

// ——— The rack ———

/**
 * A wall-hung organiser, like the ones sold for the purpose: a box of boards
 * with the cases lying on their sides in it, spines out, columns parted by
 * slats and every row on its own thin shelf. Millimetres, sized to the
 * collection; its origin is the middle of its back, against the wall.
 */
export const SHELF = { SLOT_W: 112, SLOT_H: 19, SLAT: 6, FRAME: 16, DEPTH: 80, BACK: 5, PLATE: 1.2 } as const;

export interface ShelfModel {
  group: THREE.Group;
  width: number;
  height: number;
  /** Where the case in slot `i` sits, in the shelf's own space: its centre. */
  slot(i: number): THREE.Vector3;
  dispose(): void;
}

export function buildShelf(cols: number, rows: number): ShelfModel {
  const { SLOT_W, SLOT_H, SLAT, FRAME, DEPTH, BACK, PLATE } = SHELF;
  const width = FRAME * 2 + cols * SLOT_W + (cols - 1) * SLAT;
  const height = FRAME * 2 + rows * SLOT_H;
  const innerW = width - FRAME * 2;
  const innerH = height - FRAME * 2;
  const group = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ map: woodTexture('#b0753f', 1), roughness: 0.6 });
  const inside = new THREE.MeshStandardMaterial({ map: woodTexture('#94602f', 2), roughness: 0.7 });
  const geos: THREE.BufferGeometry[] = [];
  const board = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    geos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  // The box: top and bottom run the full width, the sides between them.
  board(width, FRAME, DEPTH, 0, height / 2 - FRAME / 2, DEPTH / 2, frame);
  board(width, FRAME, DEPTH, 0, -height / 2 + FRAME / 2, DEPTH / 2, frame);
  board(FRAME, innerH, DEPTH, -width / 2 + FRAME / 2, 0, DEPTH / 2, frame);
  board(FRAME, innerH, DEPTH, width / 2 - FRAME / 2, 0, DEPTH / 2, frame);
  board(innerW, innerH, BACK, 0, 0, BACK / 2, inside);
  const inner = DEPTH - BACK;
  for (let c = 1; c < cols; c += 1) {
    const x = -width / 2 + FRAME + c * SLOT_W + (c - 1) * SLAT + SLAT / 2;
    board(SLAT, innerH, inner - 2, x, 0, BACK + (inner - 2) / 2, frame);
  }
  for (let r = 1; r < rows; r += 1) {
    const y = height / 2 - FRAME - r * SLOT_H;
    board(innerW, PLATE, inner - 6, 0, y, BACK + (inner - 6) / 2, inside);
  }
  return {
    group,
    width,
    height,
    slot(i) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      return new THREE.Vector3(
        -width / 2 + FRAME + c * (SLOT_W + SLAT) + SLOT_W / 2,
        height / 2 - FRAME - r * SLOT_H - SLOT_H + PLATE / 2 + CASE.D / 2 + 0.3,
        DEPTH - 3 - CASE.W / 2,
      );
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      frame.dispose();
      inside.dispose();
    },
  };
}
