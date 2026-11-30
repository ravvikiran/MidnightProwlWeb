import { PLAYER, STEP, param, type Tier } from "../constants";
import { type Platform, ledge, rect } from "../physics";
import type { InputState } from "../player";
import { type Rng, range } from "../rng";
import { type Drawable, type HudInfo, World } from "../world";

/** [src] love_game.gd. Layout [web] spec §6. */
export const LOVE = {
  ROWS: 7,
  COLS: 8,
  /** Platform top of row 0. [web] 800 (rows sit lower so Felicia is clear of the HUD). */
  BASE: 800,
  /** [web] row spacing 90 (original 120). A standing jump rises ~99 px with a 1/60 s step. */
  ROW_GAP: 90,
  COL_X: 200,
  COL_GAP: 200,
  HEART_W: 160,
  BREAK_BASE: 0.2,
  BREAK_PER_TIER: 0.05,
  CAT_SPEED: 150,
  CAT_MIN_X: 200,
  CAT_MAX_X: 1800,
  CAT_HIT: 45,
  CAT_STUN: 5,
  ARROW_INTERVAL: 3,
  ARROW_SPEED: 300,
  ARROW_HEART_HIT: 40,
  ARROW_PLAYER_HIT: 30,
  GIFT_HIT: 50,
  FELICIA_X: 960,
  WIN_RADIUS: 60,
  KNOCK_COOLDOWN: 1.0,
} as const;

export const rowTop = (row: number): number => LOVE.BASE - row * LOVE.ROW_GAP;
export const heartX = (col: number): number => LOVE.COL_X + col * LOVE.COL_GAP;

export interface Heart { row: number; col: number; platform: Platform }
export interface LoveCat { row: number; x: number; stunnedUntil: number }
export interface Arrow { x: number; y: number; vx: number; vy: number }

export class LoveWorld extends World {
  readonly name = "Love Game";
  readonly usesAction = true;
  readonly background = 0x1a0a1f;
  readonly music = "love_game";
  hearts: Heart[] = [];
  cats: LoveCat[] = [];
  arrows: Arrow[] = [];
  giftHeld = true;
  gift: { x: number; y: number } | null = null;
  delivered = false;
  readonly feliciaY = rowTop(LOVE.ROWS - 1) - PLAYER.H / 2;
  private nextArrowAt: number = LOVE.ARROW_INTERVAL;
  private knockCooldown = 0;

  constructor(tier: Tier, rng: Rng) {
    super(tier, rng, LOVE.FELICIA_X, rowTop(0) - PLAYER.H / 2);
    const floor = rect(-200, rowTop(0), 2320, 400, false, "floor");
    this.platforms.push(floor);
    const breakChance = LOVE.BREAK_BASE + LOVE.BREAK_PER_TIER * tier;
    // [web] One guaranteed route: each row keeps a solid heart within one column of the row
    // below's, ending at the heart under Felicia, so a level is never impossible from the start.
    const safe: number[] = new Array<number>(LOVE.ROWS).fill(0);
    let col = Math.floor(rng() * LOVE.COLS);
    for (let row = LOVE.ROWS - 1; row >= 1; row--) {
      if (row === LOVE.ROWS - 1) col = this.feliciaCol();
      else col = Math.max(0, Math.min(LOVE.COLS - 1, col + Math.floor(rng() * 3) - 1));
      safe[row] = col;
    }
    for (let row = 1; row < LOVE.ROWS; row++) {
      for (let c = 0; c < LOVE.COLS; c++) {
        const p = ledge(heartX(c), rowTop(row), LOVE.HEART_W, "heart");
        p.active = c === safe[row] || rng() >= breakChance;
        this.hearts.push({ row, col: c, platform: p });
        this.platforms.push(p);
      }
    }
    for (let row = 1; row <= 5; row++) this.cats.push({ row, x: range(rng, LOVE.CAT_MIN_X, LOVE.CAT_MAX_X), stunnedUntil: 0 });
  }

  private feliciaCol(): number {
    let best = 0;
    for (let c = 1; c < LOVE.COLS; c++) if (Math.abs(heartX(c) - LOVE.FELICIA_X) < Math.abs(heartX(best) - LOVE.FELICIA_X)) best = c;
    return best;
  }

  /** The row Freddy is standing on or nearest to (by his feet). */
  get row(): number {
    const feet = this.player.y + PLAYER.H / 2;
    return Math.max(0, Math.min(LOVE.ROWS - 1, Math.round((LOVE.BASE - feet) / LOVE.ROW_GAP)));
  }

  protected update(input: InputState): void {
    const p = this.player;
    this.knockCooldown = Math.max(0, this.knockCooldown - STEP);
    if (input.action && this.giftHeld && p.alive) {
      this.giftHeld = false;
      this.gift = { x: p.x, y: p.y };
      this.events.emit({ type: "sfx", name: "ui_confirm" });
    }
    this.updateCats();
    if (this.finished) return;
    this.updateArrows();
    if (this.finished) return;
    if (p.alive && p.body.onFloor && this.row === LOVE.ROWS - 1 && Math.hypot(p.x - LOVE.FELICIA_X, p.y - this.feliciaY) < LOVE.WIN_RADIUS) {
      this.outcome = { type: "loveWon", doubled: this.delivered || this.giftHeld };
    }
  }

  private updateCats(): void {
    const p = this.player;
    const acc = param("cat_accuracy", this.tier);
    for (const cat of this.cats) {
      if (this.time < cat.stunnedUntil) continue;
      const target = cat.x + (p.x - cat.x) * acc;
      const dx = target - cat.x;
      cat.x += Math.sign(dx) * Math.min(Math.abs(dx), LOVE.CAT_SPEED * STEP);
      cat.x = Math.max(LOVE.CAT_MIN_X, Math.min(LOVE.CAT_MAX_X, cat.x));
      const cy = rowTop(cat.row) - 20;
      if (this.gift && Math.hypot(cat.x - this.gift.x, cy - this.gift.y) < LOVE.GIFT_HIT) {
        cat.stunnedUntil = this.time + LOVE.CAT_STUN;
        this.delivered = true;
        this.events.emit({ type: "giftDelivered", x: this.gift.x, y: this.gift.y });
        this.gift = null;
        continue;
      }
      if (p.alive && Math.hypot(cat.x - p.x, cy - p.y) < LOVE.CAT_HIT) this.knockDown();
      if (this.finished) return;
    }
  }

  private updateArrows(): void {
    if (this.time >= this.nextArrowAt) {
      this.nextArrowAt = this.time + LOVE.ARROW_INTERVAL;
      const fromLeft = this.rng() < 0.5;
      const v = LOVE.ARROW_SPEED / Math.SQRT2;
      this.arrows.push({ x: fromLeft ? 50 : 1870, y: range(this.rng, 100, 400), vx: fromLeft ? v : -v, vy: v });
    }
    const p = this.player;
    this.arrows = this.arrows.filter((a) => {
      a.x += a.vx * STEP;
      a.y += a.vy * STEP;
      if (a.x < -50 || a.x > 1970 || a.y > 1130) return false;
      for (const h of this.hearts) {
        const hx = heartX(h.col);
        const hy = rowTop(h.row) + 7;
        if (Math.hypot(a.x - hx, a.y - hy) < LOVE.ARROW_HEART_HIT) {
          h.platform.active = h.platform.active === false;
          return false;
        }
      }
      if (p.alive && Math.hypot(a.x - p.x, a.y - p.y) < LOVE.ARROW_PLAYER_HIT) {
        this.knockDown();
        return false;
      }
      return true;
    });
  }

  /** Drop Freddy one row; on the bottom row that ends the Love Game [src]. */
  knockDown(): void {
    if (this.knockCooldown > 0 || this.finished) return;
    const p = this.player;
    const row = this.row;
    this.events.emit({ type: "knockedDown", x: p.x, y: p.y });
    this.events.emit({ type: "sfx", name: "hurt" });
    if (row === 0) {
      this.outcome = { type: "loveFailed" };
      return;
    }
    this.knockCooldown = LOVE.KNOCK_COOLDOWN;
    p.teleport(p.x, rowTop(row - 1) - PLAYER.H / 2 - 1);
    p.body.onFloor = false;
    p.enter("fall");
  }

  override hud(): HudInfo {
    return { objective: { label: this.giftHeld ? "Climb to Felicia (gift held)" : this.delivered ? "Climb to Felicia (gift delivered)" : "Climb to Felicia", done: this.row, total: LOVE.ROWS - 1 } };
  }

  describe(): Drawable[] {
    const d: Drawable[] = [
      { k: "rect", x: 0, y: 0, w: 1920, h: 1080, color: this.background },
      { k: "rect", x: 0, y: rowTop(0), w: 1920, h: 1080 - rowTop(0), color: 0x33142e },
    ];
    for (const h of this.hearts) {
      const x = heartX(h.col);
      const y = rowTop(h.row);
      if (h.platform.active === false) {
        d.push({ k: "rect", x: x - LOVE.HEART_W / 2, y, w: LOVE.HEART_W / 2 - 10, h: 10, color: 0x66334d, alpha: 0.6 });
        d.push({ k: "rect", x: x + 10, y, w: LOVE.HEART_W / 2 - 10, h: 10, color: 0x66334d, alpha: 0.6 });
      } else {
        d.push({ k: "rect", x: x - LOVE.HEART_W / 2, y, w: LOVE.HEART_W, h: 14, color: 0xff4d94 });
        d.push({ k: "sprite", key: "love_heart", x, y: y - 14, w: 30, h: 28, fallback: 0xff3380, shape: "heart" });
      }
    }
    for (const cat of this.cats) {
      const stunned = this.time < cat.stunnedUntil;
      d.push({ k: "sprite", key: "enemy_cat", x: cat.x, y: rowTop(cat.row) - 22, w: 48, h: 44, fallback: 0x8844aa, shape: "cat", alpha: stunned ? 0.3 : 1 });
    }
    for (const a of this.arrows) d.push({ k: "rect", x: a.x - 12, y: a.y - 2, w: 24, h: 4, color: 0xffd900 });
    d.push({ k: "sprite", key: "cupid", x: 50, y: 250, w: 48, h: 48, fallback: 0xffccdd, shape: "heart" });
    d.push({ k: "sprite", key: "cupid", x: 1870, y: 250, w: 48, h: 48, fallback: 0xffccdd, shape: "heart", flipX: true });
    if (this.gift) d.push({ k: "rect", x: this.gift.x - 14, y: this.gift.y - 14, w: 28, h: 28, color: 0xff66b3 }, { k: "rect", x: this.gift.x - 3, y: this.gift.y - 14, w: 6, h: 28, color: 0xffd900 });
    d.push({ k: "sprite", key: "felicia", x: LOVE.FELICIA_X, y: this.feliciaY, w: 64, h: 64, fallback: 0xff66b3, shape: "cat" });
    d.push(...this.playerDrawables());
    if (this.giftHeld) d.push({ k: "rect", x: this.player.x - 10, y: this.player.y - 46, w: 20, h: 20, color: 0xff66b3 });
    return d;
  }
}
