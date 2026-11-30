import { param, type Tier } from "../constants";
import { rect } from "../physics";
import type { InputState } from "../player";
import { type Rng, pick, shuffle } from "../rng";
import { type Drawable, RoomWorld } from "../world";

/** [src] cheese_room.gd */
export const CHEESE = {
  ORIGIN: { x: 600, y: 100 },
  COLS: [100, 250, 400, 550],
  ROWS: [100, 220, 340, 460],
  MICE: 4,
  MOVE_INTERVAL: 1.5,
  FLEE_MULTIPLIER: 2,
  FLEE_DISTANCE: 150,
  HOLE_RADIUS: 60,
  FLOOR: 590,
  SPAWN: { x: 300, y: 560 },
} as const;

export const holePos = (i: number): { x: number; y: number } => ({
  x: CHEESE.ORIGIN.x + (CHEESE.COLS[i % 4] as number),
  y: CHEESE.ORIGIN.y + (CHEESE.ROWS[Math.floor(i / 4)] as number),
});

/** 4×4 grid: up/down/left/right neighbours [src CONNECTION_MAP]. */
export function neighbours(i: number): number[] {
  const r = Math.floor(i / 4);
  const c = i % 4;
  const out: number[] = [];
  if (c > 0) out.push(i - 1);
  if (c < 3) out.push(i + 1);
  if (r > 0) out.push(i - 4);
  if (r < 3) out.push(i + 4);
  return out.sort((a, b) => a - b);
}

export class CheeseWorld extends RoomWorld {
  readonly name = "Cheese Maze";
  readonly room = "cheese" as const;
  readonly objectiveLabel = "Mice caught";
  readonly usesAction = true;
  readonly background = 0x261f0d;
  mice: { hole: number; nextMoveAt: number }[] = [];
  freddyHole = -1;

  constructor(tier: Tier, rng: Rng) {
    super(tier, rng, CHEESE.SPAWN.x, CHEESE.SPAWN.y);
    this.objectiveTotal = CHEESE.MICE;
    this.platforms = [rect(-200, CHEESE.FLOOR, 2320, 500, false, "floor")];
    this.addBroom(CHEESE.FLOOR);
    this.addRunningDog(CHEESE.FLOOR);
    const holes = shuffle(rng, Array.from({ length: 16 }, (_, i) => i));
    for (let i = 0; i < CHEESE.MICE; i++) this.mice.push({ hole: holes[i] as number, nextMoveAt: this.interval() });
  }

  private interval(fleeing = false): number {
    const base = CHEESE.MOVE_INTERVAL / param("mouse_speed", this.tier);
    return fleeing ? base / CHEESE.FLEE_MULTIPLIER : base;
  }

  private nearestHole(): number {
    let best = -1;
    let bestD: number = CHEESE.HOLE_RADIUS;
    for (let i = 0; i < 16; i++) {
      const h = holePos(i);
      const d = Math.hypot(this.player.x - h.x, this.player.y - h.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  protected update(input: InputState): void {
    const p = this.player;
    if (input.action && p.alive) {
      const from = this.nearestHole();
      if (from >= 0) {
        // [web] Pounce: a mouse in this hole is eaten at once; else lunge at a mouse in a
        // neighbouring hole; else hop to a random neighbour (the Godot behaviour).
        const here = this.mice.some((m) => m.hole === from);
        const near = neighbours(from).find((n) => this.mice.some((m) => m.hole === n));
        const to = here ? from : near ?? pick(this.rng, neighbours(from));
        const h = holePos(to);
        p.hold(h.x, h.y); // [web] stay inside the hole instead of falling out
        this.freddyHole = to;
        for (const m of this.mice) this.checkCatch(m);
        if (this.finished) return;
      }
    }
    this.freddyHole = p.alive ? this.nearestHole() : -1;
    for (const m of this.mice) {
      if (m.hole < 0 || this.time < m.nextMoveAt) continue;
      const before = holePos(m.hole);
      m.hole = pick(this.rng, neighbours(m.hole));
      const fh = this.freddyHole >= 0 ? holePos(this.freddyHole) : null;
      const fleeing = fh !== null && Math.hypot(fh.x - before.x, fh.y - before.y) < CHEESE.FLEE_DISTANCE;
      m.nextMoveAt = this.time + this.interval(fleeing);
      this.checkCatch(m);
      if (this.finished) return;
    }
  }

  private checkCatch(m: { hole: number }): void {
    if (m.hole < 0 || this.freddyHole < 0 || m.hole !== this.freddyHole || this.finished) return;
    const h = holePos(m.hole);
    m.hole = -1;
    this.player.setEmote("eat", 0.8);
    this.events.emit({ type: "catch", x: h.x, y: h.y, what: "mouse" });
    this.completeObjective(h.x, h.y);
  }

  describe(): Drawable[] {
    const d: Drawable[] = [
      { k: "rect", x: 0, y: 0, w: 1920, h: 1080, color: this.background },
      { k: "rect", x: 0, y: CHEESE.FLOOR, w: 1920, h: 490, color: 0x3a2f14 },
      { k: "rect", x: 500, y: 100, w: 900, h: 480, color: 0xf2b705 },
    ];
    for (let i = 0; i < 16; i++) {
      const h = holePos(i);
      const mine = i === this.freddyHole;
      d.push({ k: "circle", x: h.x, y: h.y, r: 34, color: mine ? 0x7a5a00 : 0x5c4300 });
    }
    for (const m of this.mice) {
      if (m.hole < 0) continue;
      const h = holePos(m.hole);
      d.push({ k: "sprite", key: "mouse", x: h.x, y: h.y + 4, w: 42, h: 42, fallback: 0x999999, shape: "mouse" });
    }
    d.push(...this.hazardDrawables(), ...this.playerDrawables());
    return d;
  }
}
