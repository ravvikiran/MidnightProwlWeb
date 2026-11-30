import { param, type Tier } from "./constants";
import { type Platform, bodyRect, ledge, overlaps, rect } from "./physics";
import type { InputState } from "./player";
import { type Rng, pick, range } from "./rng";
import { type Drawable, World } from "./world";

/** [src] window_manager.gd + hazard_spawner.gd. Layout [web] spec §4. */
export const HUB = {
  STREET: 900,
  SPAWN: { x: 960, y: 870 },
  CAN_W: 60,
  CAN_H: 80,
  FENCE: 730,
  COLUMNS: [760, 1060, 1360, 1660],
  ROWS: [560, 380, 200], // window centres, bottom row first
  WIN_W: 80,
  WIN_H: 60,
  SILL_OFFSET: 90,
  SILL_W: 180,
  LINES_X: [910, 1210, 1510],
  LINE_W: 200,
  OPEN_MIN: 2,
  OPEN_MAX: 5,
  THROW_CHANCE: 0.4,
  THROWN_GRAVITY: 600,
  DOG_SPEED: 300,
  DOG_INTERVAL: 5,
  DOG_W: 60,
  DOG_H: 40,
  CAT_MIN: 4,
  CAT_MAX: 8,
} as const;

export interface HubWindow {
  x: number;
  y: number;
  open: boolean;
  felicia: boolean;
  closeAt: number;
}

interface Thrown { x: number; y: number; vy: number; kind: string }

export class HubWorld extends World {
  readonly name = "Alley";
  readonly usesAction = false;
  readonly background = 0x0a0819;
  readonly music = "alleyway";
  windows: HubWindow[] = [];
  cans: Platform[] = [];
  thrown: Thrown[] = [];
  dog: { x: number; dir: number } | null = null;
  catPop: { x: number; until: number } | null = null;
  private nextOpenAt: number;
  private nextDogAt: number;
  private nextCatAt: number;
  private touchingClosed = new Set<number>();

  constructor(tier: Tier, rng: Rng, feliciaActive: boolean) {
    super(tier, rng, HUB.SPAWN.x, HUB.SPAWN.y);
    const P: Platform[] = [rect(-200, HUB.STREET, 2320, 400, false, "street")];
    const count = param("trash_cans", tier);
    for (let i = 0; i < count; i++) {
      const cx = 220 + (i * (1700 - 220)) / Math.max(1, count - 1);
      const can = rect(cx - HUB.CAN_W / 2, HUB.STREET - HUB.CAN_H, HUB.CAN_W, HUB.CAN_H, false, "can");
      this.cans.push(can);
      P.push(can);
    }
    P.push(rect(0, HUB.FENCE, 1920, 14, true, "fence"));
    for (const y of HUB.ROWS) {
      for (const x of HUB.COLUMNS) {
        this.windows.push({ x, y, open: false, felicia: false, closeAt: 0 });
        P.push(ledge(x, y + HUB.SILL_OFFSET, HUB.SILL_W, "sill"));
      }
    }
    // Clotheslines halfway between sill rows, between the window columns.
    for (const lineY of [(HUB.ROWS[0] + HUB.ROWS[1]) / 2 + HUB.SILL_OFFSET, (HUB.ROWS[1] + HUB.ROWS[2]) / 2 + HUB.SILL_OFFSET]) {
      for (const x of HUB.LINES_X) P.push(ledge(x, lineY, HUB.LINE_W, "line"));
    }
    this.platforms = P;

    if (feliciaActive) {
      const w = pick(rng, this.windows);
      w.felicia = true;
      w.open = true;
    }
    this.openRandomWindow();
    this.nextOpenAt = range(rng, HUB.OPEN_MIN, HUB.OPEN_MAX);
    this.nextDogAt = HUB.DOG_INTERVAL / param("dog_freq", tier);
    this.nextCatAt = range(rng, HUB.CAT_MIN, HUB.CAT_MAX);
  }

  protected update(_input: InputState): void {
    const t = this.time;
    if (t >= this.nextOpenAt) {
      this.openRandomWindow();
      this.nextOpenAt = t + range(this.rng, HUB.OPEN_MIN, HUB.OPEN_MAX);
    }
    for (const w of this.windows) if (w.open && !w.felicia && t >= w.closeAt) w.open = false;
    this.ensureOneOpen();
    this.updateWindowsContact();
    if (this.finished) return;
    this.updateDog(t);
    this.updateThrown();
    this.updateCat(t);
  }

  private openRandomWindow(): void {
    const closed = this.windows.filter((w) => !w.open && !w.felicia);
    if (closed.length === 0) return;
    const w = pick(this.rng, closed);
    w.open = true;
    w.closeAt = this.time + range(this.rng, param("window_open_duration_min", this.tier), param("window_open_duration_max", this.tier));
    this.events.emit({ type: "windowOpened", index: this.windows.indexOf(w) });
    if (this.rng() < HUB.THROW_CHANCE) this.thrown.push({ x: w.x, y: w.y + 40, vy: 0, kind: pick(this.rng, ["boot", "telephone", "rolling_pin"]) });
  }

  private ensureOneOpen(): void {
    if (this.windows.some((w) => w.open)) return;
    this.openRandomWindow();
  }

  private updateWindowsContact(): void {
    const p = this.player;
    if (!p.alive) return;
    const pr = bodyRect(p.body);
    this.windows.forEach((w, i) => {
      // Open windows get a more forgiving entry zone than the drawn frame.
      const pad = w.open ? 20 : 0;
      // No padding below: Freddy standing on the sill must not already be inside the window.
      const wr = { x: w.x - HUB.WIN_W / 2 - pad, y: w.y - HUB.WIN_H / 2 - pad, w: HUB.WIN_W + 2 * pad, h: HUB.WIN_H + pad };
      const touching = overlaps(pr, wr);
      if (!touching) {
        this.touchingClosed.delete(i);
        return;
      }
      if (!w.open) {
        // Bounce off a closed window, once per contact [src].
        if (!this.touchingClosed.has(i)) {
          this.touchingClosed.add(i);
          p.body.vy = -200;
          p.body.onFloor = false;
          if (p.state !== "hurt" && p.state !== "dead") p.enter("fall");
        }
        return;
      }
      // [web] Touch an open window from any direction to enter it (the Godot build only allowed
      // falling into it, which was almost impossible to hit).
      w.open = false;
      p.setEmote("happy", 1.0);
      this.outcome = { type: "enterWindow", felicia: w.felicia };
    });
  }

  private updateDog(t: number): void {
    if (!this.dog && t >= this.nextDogAt) {
      const dir = this.rng() < 0.5 ? 1 : -1;
      this.dog = { x: dir > 0 ? -80 : 2000, dir };
      this.events.emit({ type: "dogBark" });
    }
    if (this.dog) {
      this.dog.x += HUB.DOG_SPEED * param("dog_speed", this.tier) * this.dog.dir * (1 / 60);
      if (this.dog.x > 2100 || this.dog.x < -100) {
        this.dog = null;
        this.nextDogAt = t + HUB.DOG_INTERVAL / param("dog_freq", this.tier);
        return;
      }
      const r = { x: this.dog.x - HUB.DOG_W / 2, y: HUB.STREET - HUB.DOG_H, w: HUB.DOG_W, h: HUB.DOG_H };
      if (overlaps(bodyRect(this.player.body), r)) this.player.takeDamage();
    }
  }

  private updateThrown(): void {
    const pr = bodyRect(this.player.body);
    this.thrown = this.thrown.filter((o) => {
      o.vy += HUB.THROWN_GRAVITY / 60;
      o.y += o.vy / 60;
      if (o.y > 1200) return false;
      if (overlaps(pr, { x: o.x - 15, y: o.y - 15, w: 30, h: 30 })) {
        this.player.takeDamage();
        return false;
      }
      return true;
    });
  }

  private updateCat(t: number): void {
    if (this.catPop && t > this.catPop.until) this.catPop = null;
    if (t < this.nextCatAt || this.cans.length === 0) return;
    this.nextCatAt = t + range(this.rng, HUB.CAT_MIN, HUB.CAT_MAX);
    const can = pick(this.rng, this.cans);
    this.catPop = { x: can.x + can.w / 2, until: t + 0.8 };
    if (this.player.body.floor === can) this.player.takeDamage();
  }

  describe(): Drawable[] {
    const d: Drawable[] = [
      { k: "rect", x: 0, y: 0, w: 1920, h: 1080, color: this.background },
      { k: "rect", x: 640, y: 60, w: 1140, h: 640, color: 0x40261a }, // building facade
      { k: "rect", x: 0, y: HUB.FENCE, w: 1920, h: HUB.STREET - HUB.FENCE, color: 0x593319 }, // fence
      { k: "rect", x: 0, y: HUB.STREET, w: 1920, h: 180, color: 0x1f1f1f }, // street
    ];
    for (const w of this.windows) {
      const color = w.felicia ? 0xff66b3 : w.open ? 0x3a3a99 : 0x0d0d1a;
      d.push({ k: "rect", x: w.x - HUB.WIN_W / 2, y: w.y - HUB.WIN_H / 2, w: HUB.WIN_W, h: HUB.WIN_H, color });
      if (w.open) d.push({ k: "rect", x: w.x - HUB.WIN_W / 2, y: w.y - HUB.WIN_H / 2, w: HUB.WIN_W, h: HUB.WIN_H, color: w.felicia ? 0xffd6ec : 0x80ccff, line: 4 });
    }
    for (const p of this.platforms) {
      if (p.tag === "sill") d.push({ k: "rect", x: p.x, y: p.y, w: p.w, h: 12, color: 0x8a6a4a });
      if (p.tag === "line") d.push({ k: "rect", x: p.x, y: p.y, w: p.w, h: 5, color: 0xd9d9d9 });
      if (p.tag === "fence") d.push({ k: "rect", x: p.x, y: p.y, w: p.w, h: 10, color: 0x7a4a26 });
      if (p.tag === "can") d.push({ k: "rect", x: p.x, y: p.y, w: p.w, h: p.h, color: 0x4d5966 }, { k: "rect", x: p.x - 4, y: p.y, w: p.w + 8, h: 10, color: 0x6b7b8a });
    }
    if (this.catPop) d.push({ k: "sprite", key: "enemy_cat", x: this.catPop.x, y: HUB.STREET - HUB.CAN_H - 22, w: 44, h: 40, fallback: 0x8844aa, shape: "cat" });
    for (const o of this.thrown) d.push({ k: "rect", x: o.x - 13, y: o.y - 13, w: 26, h: 26, color: 0x996633 });
    if (this.dog) d.push({ k: "sprite", key: "dog", x: this.dog.x, y: HUB.STREET - HUB.DOG_H / 2, w: 70, h: 46, fallback: 0xcc6619, shape: "dog", flipX: this.dog.dir < 0 });
    d.push(...this.playerDrawables());
    return d;
  }
}
