import { BROOM, PLAYER, POINTS, RUNNING_DOG, STEP, param, type RoomId, type Tier } from "./constants";
import { EventSink } from "./events";
import { type Platform, bodyRect, overlaps } from "./physics";
import { type InputState, Player } from "./player";
import type { Rng } from "./rng";

/** What a world wants the app to do next. */
export type Outcome =
  | { type: "none" }
  | { type: "lifeLost" }
  | { type: "roomComplete"; room: RoomId; seconds: number; flawless: boolean }
  | { type: "enterWindow"; felicia: boolean }
  | { type: "loveWon"; doubled: boolean }
  | { type: "loveFailed" }
  | { type: "tutorialDone" };

/** Render description (the sim knows nothing about Phaser). Colours are 0xRRGGBB. */
export type Drawable =
  | { k: "rect"; x: number; y: number; w: number; h: number; color: number; alpha?: number; line?: number }
  | { k: "circle"; x: number; y: number; r: number; color: number; alpha?: number; line?: number }
  | { k: "sprite"; key: string; x: number; y: number; w: number; h: number; fallback: number; flipX?: boolean; alpha?: number; tint?: number; shape?: FallbackShape }
  | { k: "text"; x: number; y: number; text: string; size: number; color: string; alpha?: number };

export type FallbackShape = "cat" | "dog" | "mouse" | "spider" | "fish" | "eel" | "bird" | "broom" | "heart" | "box" | "plant" | "bowl";

export interface HudInfo {
  objective?: { label: string; done: number; total: number };
  air?: number; // 0..1, underwater only
  timeLeft?: number;
}

export abstract class World {
  readonly events = new EventSink();
  readonly player: Player;
  platforms: Platform[] = [];
  outcome: Outcome = { type: "none" };
  time = 0;
  abstract readonly name: string;
  abstract readonly usesAction: boolean;
  abstract readonly background: number;
  /** Which music track plays here. */
  abstract readonly music: string;

  constructor(readonly tier: Tier, protected readonly rng: Rng, spawnX: number, spawnY: number) {
    this.player = new Player(spawnX, spawnY, this.events);
  }

  get finished(): boolean {
    return this.outcome.type !== "none";
  }

  step(input: InputState): void {
    if (this.finished) return;
    this.time += STEP;
    this.player.step(STEP, input, this.platforms);
    this.update(input);
    if (this.player.deathFinished && !this.finished) this.outcome = { type: "lifeLost" };
  }

  protected abstract update(input: InputState): void;
  abstract describe(): Drawable[];
  hud(): HudInfo {
    return {};
  }

  /** Freddy as a drawable (sprite with a drawn-cat fallback). */
  protected playerDrawable(): Drawable {
    const p = this.player;
    const dead = p.state === "dead";
    return {
      k: "sprite", key: "freddy", x: p.x, y: p.y, w: 64, h: 64, fallback: 0x00ffff, shape: "cat",
      flipX: !p.facingRight, alpha: p.visible ? 1 : 0.35, ...(dead ? { tint: 0xff6666 } : {}),
    };
  }
}

/** Shared minigame rules [src] minigame_room_base.gd. */
export abstract class RoomWorld extends World {
  abstract readonly room: RoomId;
  abstract readonly objectiveLabel: string;
  objectiveTotal = 1;
  objectivesDone = 0;
  flawless = true;
  readonly music = "minigame";
  protected broom: { x: number; y: number; floorY: number } | null = null;
  protected dog: { x: number; y: number; dir: number } | null = null;
  protected prints: { x: number; y: number }[] = [];
  private lastPrint = { x: -999, y: -999 };

  protected addBroom(floorTop: number): void {
    this.broom = { x: 1600, y: floorTop - BROOM.H / 2, floorY: floorTop };
  }

  protected addRunningDog(floorTop: number): void {
    this.dog = { x: RUNNING_DOG.LEFT, y: floorTop - RUNNING_DOG.H / 2, dir: 1 };
  }

  override step(input: InputState): void {
    if (this.finished) return;
    super.step(input);
    if (this.finished) return;
    for (const e of this.events.peek()) if (e.type === "hurt" || e.type === "die") this.flawless = false;
    this.updateBroom();
    this.updateDog();
  }

  protected completeObjective(x: number, y: number): void {
    this.objectivesDone += 1;
    this.events.emit({ type: "objective", x, y, done: this.objectivesDone, total: this.objectiveTotal });
    if (this.objectivesDone >= this.objectiveTotal) {
      this.outcome = { type: "roomComplete", room: this.room, seconds: this.time, flawless: this.flawless };
    }
  }

  override hud(): HudInfo {
    return {
      objective: { label: this.objectiveLabel, done: this.objectivesDone, total: this.objectiveTotal },
      timeLeft: Math.max(0, POINTS.ROOM_TIME_LIMIT - this.time),
    };
  }

  private updateBroom(): void {
    const b = this.broom;
    if (!b) return;
    const p = this.player;
    // Paw prints every 40 px moved on the broom's floor (max 20).
    if (p.body.onFloor && p.body.vx !== 0 && Math.abs(p.y + PLAYER.H / 2 - b.floorY) < 2) {
      if (Math.hypot(p.x - this.lastPrint.x, p.y - this.lastPrint.y) > BROOM.PRINT_SPACING) {
        this.lastPrint = { x: p.x, y: p.y };
        this.prints.push({ x: p.x, y: b.floorY });
        if (this.prints.length > BROOM.MAX_PRINTS) this.prints.shift();
      }
    }
    const speed = BROOM.SPEED * param("broom_speed", this.tier);
    const first = this.prints[0];
    if (first) {
      b.x += Math.sign(first.x - b.x) * Math.min(speed * STEP, Math.abs(first.x - b.x));
      if (Math.abs(first.x - b.x) < BROOM.CLEAN_RADIUS) {
        this.prints.shift();
        this.events.emit({ type: "broomSweep", x: b.x, y: b.y });
      }
    } else {
      const dx = p.x - b.x;
      b.x += Math.sign(dx) * Math.min(speed * BROOM.CHASE_FACTOR * STEP, Math.abs(dx));
    }
    const broomRect = { x: b.x - BROOM.W / 2, y: b.y - BROOM.H / 2, w: BROOM.W, h: BROOM.H };
    if (p.alive && !p.invulnerable && p.state !== "held" && overlaps(bodyRect(p.body), broomRect)) {
      p.body.vx = p.x < b.x ? -BROOM.PUSH_X : BROOM.PUSH_X;
      p.body.vy = BROOM.PUSH_Y;
      p.body.onFloor = false;
      if (p.state !== "dead" && p.state !== "action") p.enter("fall");
    }
  }

  private updateDog(): void {
    const d = this.dog;
    if (!d) return;
    d.x += RUNNING_DOG.SPEED * d.dir * STEP;
    if (d.x > RUNNING_DOG.RIGHT) d.dir = -1;
    else if (d.x < RUNNING_DOG.LEFT) d.dir = 1;
    const r = { x: d.x - RUNNING_DOG.W / 2, y: d.y - RUNNING_DOG.H / 2, w: RUNNING_DOG.W, h: RUNNING_DOG.H };
    if (this.player.alive && overlaps(bodyRect(this.player.body), r)) this.player.die("dog");
  }

  protected hazardDrawables(): Drawable[] {
    const out: Drawable[] = [];
    for (const pr of this.prints) out.push({ k: "circle", x: pr.x, y: pr.y - 4, r: 5, color: 0x6b5a3a, alpha: 0.6 });
    if (this.broom) out.push({ k: "sprite", key: "broom", x: this.broom.x, y: this.broom.y, w: BROOM.W, h: BROOM.H, fallback: 0x996633, shape: "broom" });
    if (this.dog) out.push({ k: "sprite", key: "dog", x: this.dog.x, y: this.dog.y, w: 70, h: 46, fallback: 0xcc6619, shape: "dog", flipX: this.dog.dir < 0 });
    return out;
  }
}
