import { STEP, type Tier } from "../constants";
import { rect } from "../physics";
import type { InputState } from "../player";
import { type Rng, range } from "../rng";
import { type Drawable, RoomWorld } from "../world";

/** [src] dogfood_room.gd (the "Kennel"). Floors [web] spec §6. */
export const KENNEL = {
  ROWS: [520, 400, 280, 160], // Freddy's centre y on each row, bottom first
  PROXIMITY: 80,
  FILL_CLOSE: 1.0,
  FILL_EDGE: 0.3,
  DRAIN: 0.2,
  WAKE_WARNING: 0.8,
  DRINK_TIME: 1.5,
  BOWL_REACH: 80,
  DOG_OFFSET: 60,
  SPAWN: { x: 300, y: 520 },
} as const;

export interface Bowl { x: number; y: number; row: number; consumed: boolean }
export interface SleepingDog { x: number; y: number; row: number; meter: number; state: "sleeping" | "waking" | "attacking" }

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export class KennelWorld extends RoomWorld {
  readonly name = "Kennel";
  readonly room = "kennel" as const;
  readonly objectiveLabel = "Bowls emptied";
  readonly usesAction = true;
  readonly background = 0x1f1a0f;
  bowls: Bowl[] = [];
  dogs: SleepingDog[] = [];
  drinking: Bowl | null = null;
  private drinkTimer = 0;

  constructor(tier: Tier, rng: Rng) {
    super(tier, rng, KENNEL.SPAWN.x, KENNEL.SPAWN.y);
    this.platforms = KENNEL.ROWS.map((y, i) => rect(i === 0 ? -200 : 0, y + 30, i === 0 ? 2320 : 1920, i === 0 ? 500 : 14, i !== 0, `row${i}`));
    KENNEL.ROWS.forEach((y, row) => {
      const count = row < 2 ? 2 : 1;
      for (let b = 0; b < count; b++) {
        // [web] x 700 + b × 500 (original 400 + b × 500): keeps the top-row bowl clear of the HUD.
        const x = 700 + b * 500 + range(rng, -50, 50);
        this.bowls.push({ x, y, row, consumed: false });
        this.dogs.push({ x: x + KENNEL.DOG_OFFSET, y, row, meter: 0, state: "sleeping" });
      }
    });
    this.objectiveTotal = this.bowls.length;
  }

  /** Row Freddy is on: the closest row by height [src]. */
  get row(): number {
    let best = 0;
    let bestD = Infinity;
    KENNEL.ROWS.forEach((y, i) => {
      const d = Math.abs(this.player.y - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  protected update(input: InputState): void {
    const p = this.player;
    const row = this.row;
    if (input.action && !this.drinking && p.alive) {
      const bowl = this.bowls
        .filter((b) => !b.consumed && b.row === row)
        .map((b) => ({ b, d: Math.hypot(p.x - b.x, p.y - b.y) }))
        .filter(({ d }) => d < KENNEL.BOWL_REACH)
        .sort((a, b) => a.d - b.d)[0]?.b;
      if (bowl) {
        this.drinking = bowl;
        this.drinkTimer = 0;
        p.startAction(KENNEL.DRINK_TIME);
      }
    }
    if (this.drinking) {
      if (!p.alive || p.state === "hurt") this.drinking = null;
      else {
        this.drinkTimer += STEP;
        if (this.drinkTimer >= KENNEL.DRINK_TIME) {
          const bowl = this.drinking;
          bowl.consumed = true;
          this.drinking = null;
          this.completeObjective(bowl.x, bowl.y);
          if (this.finished) return;
        }
      }
    }
    for (const dog of this.dogs) {
      if (dog.state === "attacking") continue;
      const dist = Math.hypot(p.x - dog.x, p.y - dog.y);
      if (dog.row === row && dist < KENNEL.PROXIMITY && p.alive) {
        const rate = lerp(KENNEL.FILL_EDGE, KENNEL.FILL_CLOSE, 1 - dist / KENNEL.PROXIMITY);
        dog.meter = Math.min(1, dog.meter + rate * STEP);
        if (dog.meter > KENNEL.WAKE_WARNING) dog.state = "waking";
        if (dog.meter >= 1) {
          dog.state = "attacking";
          p.die("dog");
        }
      } else {
        dog.meter = Math.max(0, dog.meter - KENNEL.DRAIN * STEP);
        if (dog.meter < KENNEL.WAKE_WARNING) dog.state = "sleeping";
      }
    }
  }

  describe(): Drawable[] {
    const d: Drawable[] = [{ k: "rect", x: 0, y: 0, w: 1920, h: 1080, color: this.background }];
    KENNEL.ROWS.forEach((y, i) => d.push({ k: "rect", x: 0, y: y + 30, w: 1920, h: i === 0 ? 520 : 14, color: i === 0 ? 0x2e2614 : 0x6b5230 }));
    for (const b of this.bowls) d.push({ k: "sprite", key: "food_bowl", x: b.x, y: b.y + 14, w: 58, h: 32, fallback: 0xb38040, shape: "bowl", alpha: b.consumed ? 0.35 : 1 });
    for (const dog of this.dogs) {
      d.push({ k: "sprite", key: "sleeping_cat", x: dog.x, y: dog.y + 8, w: 72, h: 44, fallback: 0xcc8040, shape: "dog", tint: dog.state === "sleeping" ? 0xd9a066 : 0xff5050 });
      if (dog.meter > 0.02) {
        d.push({ k: "rect", x: dog.x - 30, y: dog.y - 34, w: 60, h: 8, color: 0x262633, alpha: 0.9 });
        d.push({ k: "rect", x: dog.x - 30, y: dog.y - 34, w: 60 * dog.meter, h: 8, color: dog.meter > KENNEL.WAKE_WARNING ? 0xff4d4d : 0xffb333 });
      }
      if (dog.state === "sleeping") d.push({ k: "text", x: dog.x + 26, y: dog.y - 40, text: "z", size: 28, color: "#b3b8cc" });
    }
    if (this.drinking) d.push({ k: "rect", x: this.player.x - 30, y: this.player.y - 50, w: 60 * Math.min(1, this.drinkTimer / KENNEL.DRINK_TIME), h: 8, color: 0x4de666 });
    d.push(...this.playerDrawables());
    return d;
  }
}
