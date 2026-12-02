/**
 * The things in the scene, built from boxes and planes in millimetres — the
 * case and the cassette at their real sizes — and scaled to the page by
 * whoever places them.
 *
 * The rack and the deck are not drawn to a size of their own: they are built
 * from unit pieces and stretched each frame over the HTML elements they skin,
 * so the page's layout is the model's layout.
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

// ——— The deck ———

/** A unit box, stretched over a rectangle of the page. */
const unitBox = new THREE.BoxGeometry(1, 1, 1);

export interface DeckModel {
  group: THREE.Group;
  body: THREE.Mesh;
  plate: THREE.Mesh;
  bay: THREE.Mesh;
  glass: THREE.Mesh;
  keys: THREE.Mesh[];
  cassette: CassetteModel;
  dispose(): void;
}

export const keyMat = {
  live: new THREE.MeshStandardMaterial({ color: 0xe4e4e4, roughness: 0.35, metalness: 0.15 }),
  pressed: new THREE.MeshStandardMaterial({ color: 0xb9b9b9, roughness: 0.4, metalness: 0.15 }),
  off: new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 0.5 }),
};

export function buildDeck(keyCount: number): DeckModel {
  const group = new THREE.Group();
  const body = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.45, metalness: 0.2 }));
  const plate = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color: 0x2c2c2c, roughness: 0.5, metalness: 0.3 }));
  const bay = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.8 }));
  // Smoked glass over the bay: what the reflections are for.
  const glass = new THREE.Mesh(
    unitBox,
    new THREE.MeshStandardMaterial({ color: 0x223038, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22 }),
  );
  glass.castShadow = false;
  const keys = Array.from({ length: keyCount }, () => new THREE.Mesh(unitBox, keyMat.off));
  const cassette = buildCassette();
  cassette.group.visible = false;
  group.add(body, plate, bay, cassette.group, glass, ...keys);
  shade(group);
  glass.castShadow = false;
  return {
    group,
    body,
    plate,
    bay,
    glass,
    keys,
    cassette,
    dispose() {
      cassette.dispose();
      for (const m of [body, plate, bay, glass]) (m.material as THREE.Material).dispose();
    },
  };
}

// ——— The rack ———

export interface RackModel {
  group: THREE.Group;
  back: THREE.Mesh;
  boards: THREE.Mesh[];
  dividers: THREE.Mesh[];
  divider(i: number): THREE.Mesh;
  dispose(): void;
}

export function buildRack(): RackModel {
  const group = new THREE.Group();
  const light = new THREE.MeshStandardMaterial({ map: woodTexture('#a8723f', 1), roughness: 0.62 });
  const dark = new THREE.MeshStandardMaterial({ map: woodTexture('#5e3a1e', 2), roughness: 0.75 });
  const back = new THREE.Mesh(unitBox, dark);
  const boards = Array.from({ length: 4 }, () => new THREE.Mesh(unitBox, light));
  group.add(back, ...boards);
  const dividers: THREE.Mesh[] = [];
  shade(group);
  return {
    group,
    back,
    boards,
    dividers,
    divider(i) {
      while (dividers.length <= i) {
        const d = new THREE.Mesh(unitBox, light);
        d.castShadow = d.receiveShadow = true;
        dividers.push(d);
        group.add(d);
      }
      return dividers[i];
    },
    dispose() {
      light.dispose();
      dark.dispose();
    },
  };
}

/** Stretch a unit box over a page rectangle, its front face at `front`. */
export function fit(mesh: THREE.Mesh, x: number, y: number, w: number, h: number, front: number, depth: number): void {
  mesh.position.set(x, y, front - depth / 2);
  mesh.scale.set(Math.max(w, 0.001), Math.max(h, 0.001), depth);
}
