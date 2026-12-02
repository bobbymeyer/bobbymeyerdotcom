/**
 * Everything printed in the scene, drawn on 2D canvases: the J-card's cover,
 * spine, back and inside, the cassette's label, the reels and the wood.
 *
 * Set in the site's own face, so the type on a case is the type on the page.
 */
import * as THREE from 'three';
import { NAME } from '@/site';

export interface Tape {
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
  /** Only the index's spines carry it, for the badge. */
  featured?: boolean;
}

const FONT = 'Archivo, sans-serif';

/** The face is loaded before anything is drawn, or the first spines set in a fallback. */
export function fontsReady(): Promise<unknown> {
  return Promise.all([
    document.fonts.load(`600 64px Archivo`),
    document.fonts.load(`400 64px Archivo`),
  ]).catch(() => {});
}

let maxAnisotropy = 1;
export function setAnisotropy(n: number): void {
  maxAnisotropy = n;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function texture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAnisotropy;
  return t;
}

/** Type that will not fit is cut with an ellipsis, as the HTML spine cuts it. */
function fitText(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The spine: the J-card's colour edge to edge and the name on it, read left to
 * right with the case on its side. 110 by 17, the real proportion.
 */
export function spineTexture(t: Tape): THREE.CanvasTexture {
  const [c, ctx] = canvas(1100, 170);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = t.ink;
  ctx.font = `600 84px ${FONT}`;
  ctx.textBaseline = 'middle';
  const badge = t.interactive || t.featured;
  ctx.fillText(fitText(ctx, t.title, c.width - 80 - (badge ? 140 : 0)), 40, c.height / 2 + 5);
  if (badge) drawBadge(ctx, c.width - 40 - 52, c.height / 2, 52, t);
  return texture(c);
}

const INK = { c: '#00aeef', m: '#ec008c', y: '#fff200' };

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * The index's legend, printed on the spine as the HTML badge sets it: a white
 * disc, and in it the three plates for "runs in the browser" — as a star if it
 * is featured too — or a magenta star for featured alone.
 */
function drawBadge(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: Tape): void {
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (!t.interactive) {
    ctx.fillStyle = INK.m;
    star(ctx, x, y, r * 0.72);
    return;
  }
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const o = r * 0.16;
  const plates: [string, number, number][] = [
    [INK.c, 0, -o],
    [INK.m, o * 0.87, o * 0.5],
    [INK.y, -o * 0.87, o * 0.5],
  ];
  for (const [ink, dx, dy] of plates) {
    ctx.fillStyle = ink;
    if (t.featured) star(ctx, x + dx, y + dy, r * 0.6);
    else {
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * The cover is the splash: the colour, the name over the picture, his under
 * it, the way a label sets an album.
 */
export function coverTexture(t: Tape, onReady?: () => void): THREE.CanvasTexture {
  const [c, ctx] = canvas(700, 1100);
  const tex = texture(c);
  const draw = (img?: HTMLImageElement) => {
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = t.ink;
    ctx.textBaseline = 'top';
    ctx.font = `600 64px ${FONT}`;
    const lines = wrap(ctx, t.title, c.width - 120).slice(0, 3);
    lines.forEach((line, i) => ctx.fillText(line, 60, 64 + i * 72));
    if (img) {
      const w = c.width - 120;
      const h = (w * 9) / 16;
      const y = (c.height - h) / 2 + 30;
      // Cover-fit the picture into its 16:9 band.
      const r = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const sw = w / r;
      const sh = h / r;
      ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 60, y, w, h);
    }
    ctx.font = `600 46px ${FONT}`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(NAME, 60, c.height - 64);
    tex.needsUpdate = true;
  };
  draw();
  if (t.splash) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      draw(img);
      onReady?.();
    };
    img.src = t.splash;
  }
  return tex;
}

/** The back of the J-card, through the back of the case. */
export function backTexture(t: Tape): THREE.CanvasTexture {
  const [c, ctx] = canvas(700, 1100);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#000';
  ctx.textBaseline = 'top';
  ctx.font = `600 52px ${FONT}`;
  let y = 64;
  for (const line of wrap(ctx, t.title, c.width - 120)) {
    ctx.fillText(line, 60, y);
    y += 62;
  }
  y += 24;
  ctx.font = `400 40px ${FONT}`;
  for (const line of wrap(ctx, t.summary, c.width - 120)) {
    ctx.fillText(line, 60, y);
    y += 54;
  }
  ctx.globalAlpha = 0.6;
  y += 30;
  ctx.font = `400 34px ${FONT}`;
  for (const line of wrap(ctx, t.tags.join(' · '), c.width - 120)) {
    ctx.fillText(line, 60, y);
    y += 46;
  }
  ctx.fillText(t.date, 60, c.height - 100);
  return texture(c);
}

/** The inside of the J-card: where the liner notes start. */
export function inlayTexture(t: Tape): THREE.CanvasTexture {
  const [c, ctx] = canvas(700, 1100);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#000';
  ctx.textBaseline = 'top';
  ctx.font = `600 40px ${FONT}`;
  ctx.fillText('liner notes', 60, 64);
  ctx.fillRect(60, 124, c.width - 120, 2);
  ctx.font = `600 52px ${FONT}`;
  let y = 160;
  for (const line of wrap(ctx, t.title, c.width - 120)) {
    ctx.fillText(line, 60, y);
    y += 62;
  }
  ctx.font = `400 38px ${FONT}`;
  y += 16;
  for (const line of wrap(ctx, t.summary, c.width - 120)) {
    ctx.fillText(line, 60, y);
    y += 52;
  }
  return texture(c);
}

/**
 * The cassette's label: the colour, the name, and the window onto the reels
 * cut through it. 88 by 40, laid out to match `buildCassette`.
 */
export function labelTexture(t: { title: string; bg: string; ink: string }): THREE.CanvasTexture {
  const [c, ctx] = canvas(880, 400);
  ctx.fillStyle = t.bg;
  ctx.beginPath();
  ctx.roundRect(0, 0, c.width, c.height, 24);
  ctx.fill();
  ctx.fillStyle = t.ink;
  ctx.font = `600 60px ${FONT}`;
  ctx.textBaseline = 'top';
  ctx.fillText(fitText(ctx, t.title, c.width - 80), 40, 26);
  // The window: centred, a little below the middle, where the reels are.
  ctx.fillStyle = '#141414';
  ctx.beginPath();
  ctx.roundRect(c.width / 2 - 270, 220 - 90, 540, 180, 90);
  ctx.fill();
  return texture(c);
}

let reel: THREE.CanvasTexture | null = null;

/** A reel's hub, six teeth, and a ring of wound tape. One drawing for all. */
export function reelTexture(): THREE.CanvasTexture {
  if (reel) return reel;
  const [c, ctx] = canvas(256, 256);
  const m = 128;
  ctx.fillStyle = '#4a2f1f';
  ctx.beginPath();
  ctx.arc(m, m, 126, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f1f1f1';
  ctx.beginPath();
  ctx.arc(m, m, 78, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  for (let i = 0; i < 6; i += 1) {
    ctx.save();
    ctx.translate(m, m);
    ctx.rotate((i * Math.PI) / 3);
    ctx.fillRect(-9, 30, 18, 40);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(m, m, 22, 0, Math.PI * 2);
  ctx.fill();
  reel = texture(c);
  return reel;
}

const woods = new Map<string, THREE.CanvasTexture>();

/** Grain: a base tone and long streaks of lighter and darker along it. */
export function woodTexture(base: string, seed = 1): THREE.CanvasTexture {
  const key = `${base}-${seed}`;
  const hit = woods.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  let s = seed * 9301;
  const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 140; i += 1) {
    const y = rand() * 512;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,240,220,0.10)';
    ctx.lineWidth = 1 + rand() * 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) ctx.lineTo(x, y + Math.sin(x / 60 + i) * 3 * rand());
    ctx.stroke();
  }
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  woods.set(key, t);
  return t;
}
