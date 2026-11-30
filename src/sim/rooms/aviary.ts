import { PLAYER, STEP, type Tier } from "../constants";
import { rect } from "../physics";
import type { InputState } from "../player";
import { type Rng, range } from "../rng";
import { type Drawable, RoomWorld } from "../world";

/** [src] birdcage_room.gd (the "Aviary"). Layout [web] spec §6. */
export const AVIARY = {
  FLOOR: 590,
  SPAWN: { x: 300, y: 560 },
  CRATE: { x: 620, w: 60, top: 530 },
  TABLE: { x: 750, w: 400, top: 470 },
  SHELVES: [{ x: 250, w: 300 }, { x: 1350, w: 300 }],
  SHELF_TOP: 380,
  CAGE_W: 60,
  CAGE_H: 70,
  CAGE_START: 950,
  PUSH: 150,
  FALL_LEFT: 700,
  FALL_RIGHT: 1200,
  BIRD_SPEED: 200,
  BIRD_BASE_Y: 340, // [web] original 250; lowered so the bird stays clear of the HUD
  BIRD_AMPLITUDE: 60,
  BIRD_FREQUENCY: 2,
  TURN_MIN: 1.5,
  TURN_MAX: 3,
  EDGE_LEFT: 120,
  EDGE_RIGHT: 1800,
  CATCH_RADIUS: 50,
} as const;

export class AviaryWorld extends RoomWorld {
  readonly name = "Aviary";
  readonly room = "aviary" as const;
  readonly objectiveLabel = "Bird caught";
  readonly usesAction = false;
  readonly background = 0x1a1f14;
  phase: "push" | "chase" | "done" = "push";
  cageX: number = AVIARY.CAGE_START;
  bird = { x: 0, y: 0, dir: 1, t: 0, turnAt: 0 };

  constructor(tier: Tier, rng: Rng) {
    super(tier, rng, AVIARY.SPAWN.x, AVIARY.SPAWN.y);
    const c = AVIARY.CRATE;
    const t = AVIARY.TABLE;
    this.platforms = [
      rect(-200, AVIARY.FLOOR, 2320, 500, false, "floor"),
      rect(c.x, c.top, c.w, AVIARY.FLOOR - c.top, false, "crate"),
      rect(t.x, t.top, t.w, 14, true, "table"),
      ...AVIARY.SHELVES.map((s) => rect(s.x, AVIARY.SHELF_TOP, s.w, 14, true, "shelf")),
    ];
    this.addBroom(AVIARY.FLOOR);
    this.addRunningDog(AVIARY.FLOOR);
  }

  protected update(_input: InputState): void {
    if (this.phase === "push") this.updatePush();
    else if (this.phase === "chase") this.updateChase();
  }

  private updatePush(): void {
    const p = this.player;
    const onTable = p.body.onFloor && p.body.floor?.tag === "table";
    if (onTable) {
      const left = this.cageX - AVIARY.CAGE_W / 2;
      const right = this.cageX + AVIARY.CAGE_W / 2;
      const half = PLAYER.W / 2;
      // The cage is a pushable block: Freddy can't walk through it, he shoves it at 150 px/s.
      if (p.x < this.cageX && p.x + half > left) {
        if (p.body.vx > 0) this.cageX += AVIARY.PUSH * STEP;
        p.body.x = Math.min(p.body.x, this.cageX - AVIARY.CAGE_W / 2 - half);
      } else if (p.x >= this.cageX && p.x - half < right) {
        if (p.body.vx < 0) this.cageX -= AVIARY.PUSH * STEP;
        p.body.x = Math.max(p.body.x, this.cageX + AVIARY.CAGE_W / 2 + half);
      }
    }
    if (this.cageX > AVIARY.FALL_RIGHT || this.cageX < AVIARY.FALL_LEFT) {
      this.phase = "chase";
      this.events.emit({ type: "sfx", name: "vase_break" });
      this.bird = { x: this.cageX, y: AVIARY.BIRD_BASE_Y, dir: this.rng() > 0.5 ? 1 : -1, t: 0, turnAt: range(this.rng, AVIARY.TURN_MIN, AVIARY.TURN_MAX) };
    }
  }

  private updateChase(): void {
    const b = this.bird;
    b.t += STEP;
    b.x += AVIARY.BIRD_SPEED * b.dir * STEP;
    b.y = AVIARY.BIRD_BASE_Y + Math.sin(b.t * AVIARY.BIRD_FREQUENCY * Math.PI * 2) * AVIARY.BIRD_AMPLITUDE;
    if (b.x > AVIARY.EDGE_RIGHT) b.dir = -1;
    else if (b.x < AVIARY.EDGE_LEFT) b.dir = 1;
    if (b.t >= b.turnAt) {
      b.turnAt = b.t + range(this.rng, AVIARY.TURN_MIN, AVIARY.TURN_MAX);
      b.dir *= -1;
    }
    const p = this.player;
    if (p.alive && Math.hypot(p.x - b.x, p.y - b.y) < AVIARY.CATCH_RADIUS) {
      this.phase = "done";
      this.events.emit({ type: "catch", x: b.x, y: b.y, what: "bird" });
      this.completeObjective(b.x, b.y);
    }
  }

  describe(): Drawable[] {
    const c = AVIARY.CRATE;
    const t = AVIARY.TABLE;
    const d: Drawable[] = [
      { k: "rect", x: 0, y: 0, w: 1920, h: 1080, color: this.background },
      { k: "rect", x: 0, y: AVIARY.FLOOR, w: 1920, h: 500, color: 0x262e1e },
      { k: "sprite", key: "crate", x: c.x + c.w / 2, y: c.top + (AVIARY.FLOOR - c.top) / 2, w: c.w, h: AVIARY.FLOOR - c.top, fallback: 0x8a6a3a, shape: "box" },
      { k: "rect", x: t.x, y: t.top, w: t.w, h: 16, color: 0x59331a },
      { k: "rect", x: t.x + 20, y: t.top + 16, w: 16, h: AVIARY.FLOOR - t.top - 16, color: 0x4a2a14 },
      { k: "rect", x: t.x + t.w - 36, y: t.top + 16, w: 16, h: AVIARY.FLOOR - t.top - 16, color: 0x4a2a14 },
    ];
    for (const s of AVIARY.SHELVES) d.push({ k: "rect", x: s.x, y: AVIARY.SHELF_TOP, w: s.w, h: 12, color: 0x8a5a2a });
    if (this.phase === "push") {
      d.push({ k: "rect", x: this.cageX - AVIARY.CAGE_W / 2, y: t.top - AVIARY.CAGE_H, w: AVIARY.CAGE_W, h: AVIARY.CAGE_H, color: 0xb3b300, line: 5 });
      d.push({ k: "sprite", key: "bird", x: this.cageX, y: t.top - AVIARY.CAGE_H / 2, w: 36, h: 36, fallback: 0x33cc33, shape: "bird" });
      d.push({ k: "text", x: this.cageX, y: t.top - AVIARY.CAGE_H - 34, text: "Push it off!", size: 28, color: "#ffd900" });
    } else if (this.phase === "chase") {
      d.push({ k: "sprite", key: "bird", x: this.bird.x, y: this.bird.y, w: 48, h: 48, fallback: 0x33cc33, shape: "bird", flipX: this.bird.dir < 0 });
    }
    d.push(...this.hazardDrawables(), ...this.playerDrawables());
    return d;
  }
}
