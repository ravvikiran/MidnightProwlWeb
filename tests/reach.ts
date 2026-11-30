/** Test harness: which platforms can Freddy reach from where, using only the real physics. */
import { PLAYER, STEP } from "../src/sim/constants";
import { EventSink } from "../src/sim/events";
import { type Platform, type Rect, bodyRect, overlaps } from "../src/sim/physics";
import { type InputState, NO_INPUT, Player } from "../src/sim/player";

export const input = (p: Partial<InputState> = {}): InputState => ({ ...NO_INPUT, ...p });

/** Put a fresh Freddy standing on `platform` at x and let him settle. */
export function standOn(platforms: readonly Platform[], platform: Platform, x: number): Player {
  const p = new Player(x, platform.y - PLAYER.H / 2, new EventSink());
  p.body.onFloor = true;
  p.body.floor = platform;
  for (let i = 0; i < 3; i++) p.step(STEP, NO_INPUT, platforms);
  return p;
}

export interface Maneuver {
  name: string;
  /** Input for step i (0-based). */
  at: (i: number) => InputState;
}

/** Jumps and drops, each lasting ~2.5 s. */
export function maneuvers(): Maneuver[] {
  const out: Maneuver[] = [];
  for (const d of [-1, 0, 1]) {
    out.push({ name: `stand-jump air ${d}`, at: (i) => input({ jump: i === 0, x: i > 0 ? d : 0 }) });
    if (d !== 0) {
      out.push({ name: `walk-jump ${d}`, at: (i) => input({ x: d, jump: i === 6 }) });
      out.push({ name: `run-jump ${d}`, at: (i) => input({ x: d, jump: i === 22 }) });
      out.push({ name: `run-jump-brake ${d}`, at: (i) => input({ x: i < 22 ? d : i < 40 ? d : -d, jump: i === 22 }) });
      out.push({ name: `walk-off ${d}`, at: (i) => input({ x: i < 60 ? d : 0 }) });
    }
  }
  out.push({ name: "drop", at: () => input({ down: true, y: 1 }) });
  return out;
}

/** Run one maneuver; returns the first platform landed on after leaving the start, and
 *  every rectangle-probe that Freddy touched while falling (vy > 0). */
export function simulate(platforms: readonly Platform[], from: Platform, x: number, m: Maneuver, probes: Rect[] = []) {
  const p = standOn(platforms, from, x);
  let left = false;
  const touchedFalling = new Set<number>();
  const touchedAny = new Set<number>();
  let minCenterY = p.y;
  for (let i = 0; i < 150; i++) {
    p.step(STEP, m.at(i), platforms);
    minCenterY = Math.min(minCenterY, p.y);
    const r = bodyRect(p.body);
    probes.forEach((pr, k) => {
      if (overlaps(r, pr)) {
        touchedAny.add(k);
        if (p.body.vy > 0) touchedFalling.add(k);
      }
    });
    if (!p.body.onFloor) left = true;
    else if (left) return { landed: p.body.floor, touchedFalling, touchedAny, minCenterY, x: p.x };
  }
  return { landed: p.body.onFloor ? p.body.floor : null, touchedFalling, touchedAny, minCenterY, x: p.x };
}

/** Sample start x positions along a platform. */
export function samples(pl: Platform, spacing = 40): number[] {
  const out: number[] = [];
  const lo = Math.max(pl.x + 10, 0);
  const hi = Math.min(pl.x + pl.w - 10, 1920);
  const n = Math.max(3, Math.ceil((hi - lo) / spacing) + 1);
  for (let i = 0; i < n; i++) out.push(lo + ((hi - lo) * i) / (n - 1));
  return out;
}

/** Breadth-first search over platforms. Returns the set of reachable platforms. */
export function reachable(platforms: readonly Platform[], start: Platform, spacing = 40): Set<Platform> {
  const seen = new Set<Platform>([start]);
  const queue = [start];
  const ms = maneuvers();
  while (queue.length > 0) {
    const from = queue.shift() as Platform;
    for (const x of samples(from, spacing)) {
      for (const m of ms) {
        const r = simulate(platforms, from, x, m);
        if (r.landed && !seen.has(r.landed)) {
          seen.add(r.landed);
          queue.push(r.landed);
        }
      }
    }
  }
  return seen;
}
