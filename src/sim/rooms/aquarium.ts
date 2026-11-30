import { STEP, param, type Tier } from "../constants";
import { bodyRect, rect } from "../physics";
import type { InputState } from "../player";
import { type Rng, range } from "../rng";
import { type Drawable, type HudInfo, RoomWorld } from "../world";
import { circleHitsRect } from "./library";

/** [src] fishbowl_room.gd (the "Aquarium"). Floor and table [web] spec §6. */
export const AQUARIUM = {
  FLOOR: 580,
  SPAWN: { x: 300, y: 550 },
  TABLE: { x: 760, w: 400, top: 500 },
  BOWL: { x: 960, y: 450, r: 80 },
  BOUNDS: { x: 300, y: 100, w: 1320, h: 700 },
  SURFACE: 120,
  FISH: 12,
  MAX_AIR: 30,
  AIR_DRAIN: 1,
  FISH_MIN: 80,
  FISH_MAX: 150,
  EAT_RADIUS: 40,
  EEL_BASE: 120,
  EEL_PER_TIER: 20,
  EEL_RADIUS: 35,
} as const;

interface Swimmer { x: number; y: number; vx: number; vy: number; alive: boolean }

export class AquariumWorld extends RoomWorld {
  readonly name = "Aquarium";
  readonly room = "aquarium" as const;
  readonly objectiveLabel = "Fish eaten";
  readonly usesAction = false;
  readonly background = 0x0d1a26;
  phase: "room" | "underwater" = "room";
  air: number = AQUARIUM.MAX_AIR;
  fish: Swimmer[] = [];
  eels: Swimmer[] = [];

  constructor(tier: Tier, rng: Rng) {
    super(tier, rng, AQUARIUM.SPAWN.x, AQUARIUM.SPAWN.y);
    this.objectiveTotal = AQUARIUM.FISH;
    const t = AQUARIUM.TABLE;
    this.platforms = [rect(-200, AQUARIUM.FLOOR, 2320, 500, false, "floor"), rect(t.x, t.top, t.w, 14, true, "table")];
  }

  protected update(_input: InputState): void {
    const p = this.player;
    if (this.phase === "room") {
      const b = AQUARIUM.BOWL;
      if (p.alive && circleHitsRect(b.x, b.y, b.r, bodyRect(p.body))) this.dive();
      return;
    }
    // Keep Freddy inside the tank (the original had no walls underwater).
    const B = AQUARIUM.BOUNDS;
    p.body.x = Math.max(B.x + 20, Math.min(B.x + B.w - 20, p.body.x));
    p.body.y = Math.max(B.y + 10, Math.min(B.y + B.h - 30, p.body.y));
    this.air -= AQUARIUM.AIR_DRAIN * STEP;
    if (p.y <= AQUARIUM.SURFACE) this.air = AQUARIUM.MAX_AIR;
    if (this.air <= 0 && p.alive) {
      this.air = 0;
      p.die("drowning");
    }
    for (const f of this.fish) {
      if (!f.alive) continue;
      this.swim(f);
      if (this.rng() < 0.01) this.turn(f); // [src] random 1% turn per step
      if (p.alive && Math.hypot(p.x - f.x, p.y - f.y) < AQUARIUM.EAT_RADIUS) {
        f.alive = false;
        this.events.emit({ type: "catch", x: f.x, y: f.y, what: "fish" });
        for (let i = 0; i < param("eel_per_fish", this.tier); i++) this.spawnEel();
        this.completeObjective(f.x, f.y);
        if (this.finished) return;
      }
    }
    for (const e of this.eels) {
      this.swim(e);
      if (p.alive && Math.hypot(p.x - e.x, p.y - e.y) < AQUARIUM.EEL_RADIUS) {
        this.events.emit({ type: "sfx", name: "eel_zap" });
        p.die("eel");
      }
    }
  }

  dive(): void {
    this.phase = "underwater";
    this.air = AQUARIUM.MAX_AIR;
    this.player.enterSwim();
    this.events.emit({ type: "splash", x: this.player.x, y: this.player.y });
    this.platforms = [];
    const B = AQUARIUM.BOUNDS;
    for (let i = 0; i < AQUARIUM.FISH; i++) {
      const a = this.rng() * Math.PI * 2;
      const s = range(this.rng, AQUARIUM.FISH_MIN, AQUARIUM.FISH_MAX);
      this.fish.push({ x: range(this.rng, B.x + 50, B.x + B.w - 50), y: range(this.rng, B.y + 50, B.y + B.h - 50), vx: Math.cos(a) * s, vy: Math.sin(a) * s, alive: true });
    }
  }

  private spawnEel(): void {
    const B = AQUARIUM.BOUNDS;
    const a = this.rng() * Math.PI * 2;
    const s = AQUARIUM.EEL_BASE + this.tier * AQUARIUM.EEL_PER_TIER;
    let x = range(this.rng, B.x, B.x + B.w);
    let y = range(this.rng, B.y, B.y + B.h);
    // [web] never spawn an eel on top of Freddy (an instant, unavoidable death).
    if (Math.hypot(x - this.player.x, y - this.player.y) < 200) {
      x = this.player.x < B.x + B.w / 2 ? B.x + B.w - 60 : B.x + 60;
      y = this.player.y < B.y + B.h / 2 ? B.y + B.h - 60 : B.y + 60;
    }
    this.eels.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, alive: true });
  }

  private swim(s: Swimmer): void {
    const B = AQUARIUM.BOUNDS;
    s.x += s.vx * STEP;
    s.y += s.vy * STEP;
    if (s.x < B.x || s.x > B.x + B.w) s.vx *= -1;
    if (s.y < B.y || s.y > B.y + B.h) s.vy *= -1;
    s.x = Math.max(B.x, Math.min(B.x + B.w, s.x));
    s.y = Math.max(B.y, Math.min(B.y + B.h, s.y));
  }

  private turn(s: Swimmer): void {
    const speed = Math.hypot(s.vx, s.vy);
    const a = this.rng() * Math.PI * 2;
    s.vx = Math.cos(a) * speed;
    s.vy = Math.sin(a) * speed;
  }

  override hud(): HudInfo {
    return { ...super.hud(), ...(this.phase === "underwater" ? { air: this.air / AQUARIUM.MAX_AIR } : {}) };
  }

  describe(): Drawable[] {
    const d: Drawable[] = [{ k: "rect", x: 0, y: 0, w: 1920, h: 1080, color: this.background }];
    if (this.phase === "room") {
      const t = AQUARIUM.TABLE;
      d.push(
        { k: "rect", x: 0, y: AQUARIUM.FLOOR, w: 1920, h: 500, color: 0x14202b },
        { k: "rect", x: t.x, y: t.top, w: t.w, h: AQUARIUM.FLOOR - t.top, color: 0x59331a },
        { k: "circle", x: AQUARIUM.BOWL.x, y: AQUARIUM.BOWL.y, r: 70, color: 0x3366cc, alpha: 0.55 },
        { k: "circle", x: AQUARIUM.BOWL.x, y: AQUARIUM.BOWL.y, r: 70, color: 0x99ccff, line: 4 },
        { k: "text", x: AQUARIUM.BOWL.x, y: AQUARIUM.BOWL.y - 110, text: "Jump in!", size: 30, color: "#80ccff" },
      );
    } else {
      const B = AQUARIUM.BOUNDS;
      d.push(
        { k: "rect", x: B.x, y: B.y, w: B.w, h: B.h, color: 0x1a4d80, alpha: 0.85 },
        { k: "rect", x: B.x, y: B.y, w: B.w, h: AQUARIUM.SURFACE - B.y, color: 0x80ccff, alpha: 0.5 },
        { k: "rect", x: B.x, y: B.y, w: B.w, h: B.h, color: 0x99ccff, line: 6 },
      );
      for (const f of this.fish) if (f.alive) d.push({ k: "sprite", key: "fish", x: f.x, y: f.y, w: 42, h: 42, fallback: 0xff9933, shape: "fish", flipX: f.vx < 0 });
      for (const e of this.eels) d.push({ k: "sprite", key: "eel", x: e.x, y: e.y, w: 70, h: 24, fallback: 0x66ff33, shape: "eel", flipX: e.vx < 0 });
    }
    d.push(...this.playerDrawables());
    return d;
  }
}
