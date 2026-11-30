import { STEP, param, type Tier } from "../constants";
import { bodyRect, ledge, overlaps, rect } from "../physics";
import type { InputState } from "../player";
import type { Rng } from "../rng";
import { type Drawable, RoomWorld } from "../world";

/** [src] vase_room.gd (the "Library"). Layout [web] spec §6. */
export const LIBRARY = {
  FLOOR: 610,
  SPAWN: { x: 300, y: 580 },
  BOOKCASE: { x: 1280, y: 200, w: 240, h: 410 },
  SHELVES: [515, 420, 325, 230],
  PLANTS: [1320, 1400, 1480],
  PLANT_Y: 220, // standing on the top shelf (y 230), clear of the HUD
  SPIDER_H: 120,
  SPIDER_DROP: 500,
  SPIDER_ASCEND: 200,
  DROP_THRESHOLD: 10,
  ASCEND_THRESHOLD: 60,
  CEILING: 20,
  SPIDER_FLOOR: 600,
  SPIDER_R: 25,
} as const;

type SpiderState = "tracking" | "dropping" | "ascending";

export class LibraryWorld extends RoomWorld {
  readonly name = "Library";
  readonly room = "library" as const;
  readonly objectiveLabel = "Plants collected";
  readonly usesAction = false;
  readonly background = 0x1a141f;
  spider = { x: 960, y: LIBRARY.CEILING as number, state: "tracking" as SpiderState };
  plants: { x: number; y: number; taken: boolean }[];

  constructor(tier: Tier, rng: Rng) {
    super(tier, rng, LIBRARY.SPAWN.x, LIBRARY.SPAWN.y);
    this.objectiveTotal = LIBRARY.PLANTS.length;
    const bc = LIBRARY.BOOKCASE;
    this.platforms = [
      rect(-200, LIBRARY.FLOOR, 2320, 500, false, "floor"),
      ...LIBRARY.SHELVES.map((y) => ledge(bc.x + bc.w / 2, y, bc.w, "shelf")),
    ];
    this.plants = LIBRARY.PLANTS.map((x) => ({ x, y: LIBRARY.PLANT_Y, taken: false }));
    this.addBroom(LIBRARY.FLOOR);
  }

  protected update(_input: InputState): void {
    const p = this.player;
    const pr = bodyRect(p.body);
    for (const pl of this.plants) {
      if (pl.taken || !p.alive) continue;
      if (overlaps(pr, { x: pl.x - 15, y: pl.y - 20, w: 30, h: 20 })) {
        pl.taken = true;
        this.completeObjective(pl.x, pl.y);
        if (this.finished) return;
      }
    }
    this.updateSpider();
  }

  private updateSpider(): void {
    const s = this.spider;
    const p = this.player;
    const mult = param("spider_speed", this.tier);
    switch (s.state) {
      case "tracking": {
        const dx = p.x - s.x;
        if (Math.abs(dx) > LIBRARY.DROP_THRESHOLD) s.x += Math.sign(dx) * LIBRARY.SPIDER_H * mult * STEP;
        else s.state = "dropping";
        break;
      }
      case "dropping":
        s.y += LIBRARY.SPIDER_DROP * mult * STEP;
        if (Math.abs(p.x - s.x) > LIBRARY.ASCEND_THRESHOLD || s.y > LIBRARY.SPIDER_FLOOR) s.state = "ascending";
        break;
      case "ascending":
        s.y -= LIBRARY.SPIDER_ASCEND * STEP;
        if (s.y <= LIBRARY.CEILING) {
          s.y = LIBRARY.CEILING;
          s.state = "tracking";
        }
        break;
    }
    if (p.alive && circleHitsRect(s.x, s.y, LIBRARY.SPIDER_R, bodyRect(p.body))) p.die("spider");
  }

  describe(): Drawable[] {
    const bc = LIBRARY.BOOKCASE;
    const d: Drawable[] = [
      { k: "rect", x: 0, y: 0, w: 1920, h: 1080, color: this.background },
      { k: "rect", x: 0, y: LIBRARY.FLOOR, w: 1920, h: 470, color: 0x2a2030 },
      { k: "rect", x: bc.x, y: bc.y, w: bc.w, h: bc.h, color: 0x59331a },
    ];
    for (const y of LIBRARY.SHELVES) d.push({ k: "rect", x: bc.x - 6, y, w: bc.w + 12, h: 12, color: 0x8a5a2a });
    for (const pl of this.plants) if (!pl.taken) d.push({ k: "sprite", key: "potted_plant", x: pl.x, y: pl.y - 22, w: 34, h: 44, fallback: 0x00b333, shape: "plant" });
    const s = this.spider;
    d.push({ k: "rect", x: s.x - 1, y: 0, w: 2, h: Math.max(0, s.y - LIBRARY.SPIDER_R), color: 0x888888, alpha: 0.6 });
    d.push({ k: "sprite", key: "spider", x: s.x, y: s.y, w: 54, h: 54, fallback: 0x333333, shape: "spider" });
    d.push(...this.hazardDrawables(), ...this.playerDrawables());
    return d;
  }
}

export function circleHitsRect(cx: number, cy: number, r: number, rc: { x: number; y: number; w: number; h: number }): boolean {
  const nx = Math.max(rc.x, Math.min(cx, rc.x + rc.w));
  const ny = Math.max(rc.y, Math.min(cy, rc.y + rc.h));
  return Math.hypot(cx - nx, cy - ny) < r;
}
