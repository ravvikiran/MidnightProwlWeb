/** Minimal deterministic platformer physics: axis-aligned boxes, solid and one-way platforms. */

export interface Rect {
  x: number; // left
  y: number; // top
  w: number;
  h: number;
}

export interface Platform extends Rect {
  /** One-way: you pass up through it and land on it while falling. */
  oneWay: boolean;
  /** When false the platform is ignored (e.g. a broken heart). */
  active?: boolean;
  tag?: string;
}

/** A centred box that moves (Freddy). */
export interface Body {
  x: number; // centre
  y: number; // centre
  w: number;
  h: number;
  vx: number;
  vy: number;
  onFloor: boolean;
  onCeiling: boolean;
  floor: Platform | null;
  /** One-way platform being dropped through (ignored until the body is below it). */
  dropping: Platform | null;
}

export const makeBody = (x: number, y: number, w: number, h: number): Body => ({
  x, y, w, h, vx: 0, vy: 0, onFloor: false, onCeiling: false, floor: null, dropping: null,
});

export const rect = (x: number, y: number, w: number, h: number, oneWay = false, tag?: string): Platform => ({
  x, y, w, h, oneWay, ...(tag ? { tag } : {}),
});

/** Horizontal ledge given its centre x, top y and width. */
export const ledge = (cx: number, top: number, w: number, tag?: string): Platform => rect(cx - w / 2, top, w, 14, true, tag);

const EPS = 0.5;
const isActive = (p: Platform): boolean => p.active !== false;

export const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export const bodyRect = (b: Body): Rect => ({ x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h });

export const dist = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(ax - bx, ay - by);

/** Move a body by its velocity over dt and resolve collisions (like Godot's move_and_slide). */
export function moveBody(b: Body, dt: number, platforms: readonly Platform[]): void {
  const halfW = b.w / 2;
  const halfH = b.h / 2;
  const prevBottom = b.y + halfH;
  const prevTop = b.y - halfH;

  // Finish a drop-through once the body is fully below that platform's top.
  if (b.dropping && b.y - halfH > b.dropping.y) b.dropping = null;

  // --- X axis: only solid platforms block sideways movement.
  b.x += b.vx * dt;
  for (const p of platforms) {
    if (p.oneWay || !isActive(p)) continue;
    const r = bodyRect(b);
    if (!overlaps(r, p)) continue;
    // Standing exactly on top / touching underneath is not a side hit.
    if (prevBottom <= p.y + EPS || prevTop >= p.y + p.h - EPS) continue;
    if (b.vx > 0) b.x = p.x - halfW;
    else if (b.vx < 0) b.x = p.x + p.w + halfW;
    b.vx = 0;
  }

  // --- Y axis
  b.y += b.vy * dt;
  b.onFloor = false;
  b.onCeiling = false;
  b.floor = null;
  for (const p of platforms) {
    if (!isActive(p) || p === b.dropping) continue;
    const r = bodyRect(b);
    if (!overlaps(r, p)) continue;
    if (b.vy >= 0 && prevBottom <= p.y + EPS) {
      b.y = p.y - halfH;
      b.vy = 0;
      b.onFloor = true;
      b.floor = p;
    } else if (!p.oneWay && b.vy < 0 && prevTop >= p.y + p.h - EPS) {
      b.y = p.y + p.h + halfH;
      b.vy = 0;
      b.onCeiling = true;
    }
  }

  // Resting contact: standing still exactly on a surface still counts as on the floor.
  if (!b.onFloor && b.vy >= 0) {
    const bottom = b.y + halfH;
    for (const p of platforms) {
      if (!isActive(p) || p === b.dropping) continue;
      const horizontal = b.x - halfW < p.x + p.w && b.x + halfW > p.x;
      if (horizontal && Math.abs(bottom - p.y) <= EPS) {
        b.onFloor = true;
        b.floor = p;
        b.y = p.y - halfH;
        break;
      }
    }
  }
}
