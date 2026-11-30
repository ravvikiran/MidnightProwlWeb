import Phaser from "phaser";
import { WORLD_H, WORLD_W, type Tier } from "../sim/constants";
import type { Drawable, World } from "../sim/world";
import { drawShape } from "./shapes";

/** What the scene needs from the app. */
export interface SceneHost {
  /** Advance the simulation by real elapsed seconds (fixed steps inside). */
  frame(realDt: number): void;
  readonly world: World | null;
  readonly tier: Tier;
  readonly reduceMotion: boolean;
  readonly showParticles: boolean;
  readonly shakeEnabled: boolean;
  sceneReady(scene: PlayScene): void;
}

/** Image files, keyed by texture name. Missing files fall back to drawn shapes. */
const IMAGES: Record<string, string> = {
  mouse: "sprites/entities/mouse.png",
  spider: "sprites/entities/spider.png",
  fish: "sprites/entities/fish.png",
  bird: "sprites/entities/bird.png",
  food_bowl: "sprites/entities/food_bowl.png",
  potted_plant: "sprites/environments/potted_plant.png",
  sleeping_cat: "sprites/environments/sleeping_cat.png",
  crate: "sprites/environments/crate.png",
  cat_pose_wash: "sprites/entities/cat_pose_wash.png",
  // sprites/ui/heart_full.png is not a heart in the source art, so Love Game hearts are drawn.
};
for (let i = 0; i < 10; i++) {
  IMAGES[`freddy_${i}`] = `sprites/freddy/idle_${i}.png`;
  IMAGES[`felicia_${i}`] = `sprites/felicia/idle_${i}.png`;
}
const ANIMATED = new Set(["freddy", "felicia"]);

/** Ambient tint per difficulty tier (atmosphere, spec §10). */
const TIER_SKY: readonly [number, number][] = [
  [0x101640, 0x050514],
  [0x1a1f55, 0x0a0820],
  [0x2a1640, 0x0d0514],
  [0x3a1020, 0x0d0508],
];
const TIER_TINT: readonly number[] = [0x3050ff, 0x30a0ff, 0xff7a30, 0xff3050];

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: number; size: number; gravity: number }
interface Floater { text: Phaser.GameObjects.Text; life: number; max: number; vy: number; scaleFrom: number }
interface Mote { x: number; y: number; vx: number; vy: number; r: number }

const lerpColor = (a: number, b: number, t: number): number => {
  const c = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(a), Phaser.Display.Color.ValueToColor(b), 100, Math.round(t * 100));
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
};

export class PlayScene extends Phaser.Scene {
  private gfx: Phaser.GameObjects.Graphics[] = [];
  private images: Phaser.GameObjects.Image[] = [];
  private texts: Phaser.GameObjects.Text[] = [];
  private used = { g: 0, i: 0, t: 0, depth: 0 };
  private sky!: Phaser.GameObjects.Graphics;
  private fxLayer!: Phaser.GameObjects.Graphics;
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private motes: Mote[] = [];
  private flashTimes: number[] = [];
  private vignette = 0;
  private skyTier = 0;
  private skyFrom: Tier = 0;
  private skyTo: Tier = 0;
  private skyT = 1;
  private elapsed = 0;

  constructor(private readonly host: SceneHost, private readonly assetBase: string) {
    super("play");
  }

  preload(): void {
    this.load.setBaseURL(this.assetBase);
    this.load.on("loaderror", () => undefined); // missing art: the drawn fallback is used
    for (const [key, path] of Object.entries(IMAGES)) this.load.image(key, path);
  }

  create(): void {
    this.sky = this.add.graphics().setDepth(-10);
    this.fxLayer = this.add.graphics().setDepth(100000);
    for (let i = 0; i < 40; i++) {
      this.motes.push({ x: Math.random() * WORLD_W, y: Math.random() * WORLD_H, vx: (Math.random() - 0.5) * 12, vy: -4 - Math.random() * 8, r: 1 + Math.random() * 2 });
    }
    this.host.sceneReady(this);
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.25);
    this.elapsed += dt;
    this.host.frame(dt);
    this.drawWorld(this.host.world);
    this.updateFx(dt);
  }

  // --- world rendering -------------------------------------------------------

  private textureOk(key: string): boolean {
    if (!this.textures.exists(key)) return false;
    const f = this.textures.getFrame(key);
    return f !== null && f.width > 1 && f.height > 1;
  }

  private nextGraphics(): Phaser.GameObjects.Graphics {
    let g = this.gfx[this.used.g];
    if (!g) {
      g = this.add.graphics();
      this.gfx.push(g);
    }
    this.used.g += 1;
    g.clear().setVisible(true).setDepth(this.used.depth++);
    return g;
  }

  private drawWorld(world: World | null): void {
    this.used = { g: 0, i: 0, t: 0, depth: 0 };
    this.drawSky();
    if (!world) {
      this.hideUnused();
      return;
    }
    let g: Phaser.GameObjects.Graphics | null = null;
    const shapes = (): Phaser.GameObjects.Graphics => (g ??= this.nextGraphics());
    const list = world.describe();
    list.forEach((d, idx) => {
      // The first full-screen rect is the room's backdrop: tint it with the tier sky instead.
      if (idx === 0 && d.k === "rect" && d.w >= WORLD_W && d.h >= WORLD_H) {
        shapes().fillStyle(d.color, 0.55).fillRect(0, 0, WORLD_W, WORLD_H);
        return;
      }
      switch (d.k) {
        case "rect": {
          const gg = shapes();
          if (d.line) gg.lineStyle(d.line, d.color, d.alpha ?? 1).strokeRect(d.x, d.y, d.w, d.h);
          else gg.fillStyle(d.color, d.alpha ?? 1).fillRect(d.x, d.y, d.w, d.h);
          break;
        }
        case "circle": {
          const gg = shapes();
          if (d.line) gg.lineStyle(d.line, d.color, d.alpha ?? 1).strokeCircle(d.x, d.y, d.r);
          else gg.fillStyle(d.color, d.alpha ?? 1).fillCircle(d.x, d.y, d.r);
          break;
        }
        case "sprite":
          if (this.drawSprite(d)) g = null;
          else drawShape(shapes(), d.shape ?? "box", d.x, d.y, d.w, d.h, d.tint ?? d.fallback, d.flipX === true, d.alpha ?? 1);
          break;
        case "text":
          this.drawText(d);
          g = null;
          break;
      }
    });
    this.hideUnused();
  }

  /** Returns false when the art is missing (caller draws the fallback shape). */
  private drawSprite(d: Extract<Drawable, { k: "sprite" }>): boolean {
    let key = d.key;
    if (ANIMATED.has(key)) key = `${key}_${Math.floor(this.elapsed * (d.fps ?? 8)) % 10}`;
    if (!this.textureOk(key)) return false;
    let img = this.images[this.used.i];
    if (!img) {
      img = this.add.image(0, 0, key);
      this.images.push(img);
    }
    this.used.i += 1;
    if (img.texture.key !== key) img.setTexture(key);
    img.setPosition(d.x, d.y).setDisplaySize(d.w, d.h).setFlipX(d.flipX === true).setRotation(d.rot ?? 0).setAlpha(d.alpha ?? 1).setVisible(true).setDepth(this.used.depth++);
    if (d.tint !== undefined) img.setTint(d.tint);
    else img.clearTint();
    return true;
  }

  private drawText(d: Extract<Drawable, { k: "text" }>): void {
    let t = this.texts[this.used.t];
    if (!t) {
      t = this.add.text(0, 0, "", { fontFamily: "system-ui, sans-serif", fontStyle: "bold", stroke: "#050514", strokeThickness: 6 }).setOrigin(0.5);
      this.texts.push(t);
    }
    this.used.t += 1;
    if (t.text !== d.text) t.setText(d.text);
    t.setFontSize(d.size).setColor(d.color).setPosition(d.x, d.y).setAlpha(d.alpha ?? 1).setVisible(true).setDepth(this.used.depth++);
  }

  private hideUnused(): void {
    for (let i = this.used.g; i < this.gfx.length; i++) this.gfx[i]!.setVisible(false);
    for (let i = this.used.i; i < this.images.length; i++) this.images[i]!.setVisible(false);
    for (let i = this.used.t; i < this.texts.length; i++) this.texts[i]!.setVisible(false);
  }

  private drawSky(): void {
    const tier = this.host.tier;
    if (tier !== this.skyTo) {
      this.skyFrom = this.skyTo;
      this.skyTo = tier;
      this.skyT = this.host.reduceMotion ? 1 : 0;
    }
    const from = TIER_SKY[this.skyFrom]!;
    const to = TIER_SKY[this.skyTo]!;
    const t = this.skyT;
    const top = lerpColor(from[0], to[0], t);
    const bottom = lerpColor(from[1], to[1], t);
    this.sky.clear();
    this.sky.fillGradientStyle(top, top, bottom, bottom, 1);
    this.sky.fillRect(0, 0, WORLD_W, WORLD_H);
    this.skyTier = tier;
  }

  // --- effects ------------------------------------------------------------------

  private updateFx(dt: number): void {
    this.skyT = Math.min(1, this.skyT + dt / 2); // 2 s cross-fade between tiers
    const g = this.fxLayer;
    g.clear();
    // Ambient tint and drifting motes.
    const tint = lerpColor(TIER_TINT[this.skyFrom]!, TIER_TINT[this.skyTo]!, this.skyT);
    g.fillStyle(tint, 0.05).fillRect(0, 0, WORLD_W, WORLD_H);
    const still = this.host.reduceMotion;
    g.fillStyle(0xffffff, 0.25);
    for (const m of this.motes) {
      if (!still) {
        m.x = (m.x + m.vx * dt + WORLD_W) % WORLD_W;
        m.y = (m.y + m.vy * dt + WORLD_H) % WORLD_H;
      }
      g.fillCircle(m.x, m.y, m.r);
    }
    // Particles.
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      g.fillStyle(p.color, Math.min(1, p.life / p.max + 0.2));
      g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      return true;
    });
    // Damage vignette.
    if (this.vignette > 0) {
      this.vignette = Math.max(0, this.vignette - dt);
      const a = (this.vignette / 0.4) * 0.5;
      for (let i = 0; i < 6; i++) g.lineStyle(40, 0xff0000, a * (1 - i / 6)).strokeRect(20 + i * 40, 20 + i * 40, WORLD_W - 40 - i * 80, WORLD_H - 40 - i * 80);
    }
    // Floating text.
    this.floaters = this.floaters.filter((f) => {
      f.life -= dt;
      if (f.life <= 0) {
        f.text.destroy();
        return false;
      }
      const k = 1 - f.life / f.max;
      if (!still) f.text.y += f.vy * dt;
      f.text.setAlpha(Math.min(1, (f.life / f.max) * 2));
      const s = f.scaleFrom + (1 - f.scaleFrom) * Math.min(1, k * 4);
      f.text.setScale(still ? 1 : s);
      return true;
    });
  }

  shake(level: "small" | "medium" | "heavy" | number, ms?: number): void {
    if (this.host.reduceMotion || !this.host.shakeEnabled) return;
    const table = { small: [4, 150], medium: [10, 300], heavy: [16, 500] } as const;
    const [px, dur] = typeof level === "number" ? [level, ms ?? 100] : table[level];
    this.cameras.main.shake(dur, px / WORLD_W, true);
  }

  /** Full-screen flash, limited to 3 per second (WCAG 2.3.1). */
  flash(color: number, ms: number): void {
    if (this.host.reduceMotion) return;
    const now = performance.now();
    this.flashTimes = this.flashTimes.filter((t) => now - t < 1000);
    if (this.flashTimes.length >= 3) return;
    this.flashTimes.push(now);
    const c = Phaser.Display.Color.ValueToColor(color);
    this.cameras.main.flash(ms, c.red, c.green, c.blue, true);
  }

  damageVignette(): void {
    if (!this.host.reduceMotion) this.vignette = 0.4;
  }

  burst(kind: "dust" | "dustBig" | "sparkle" | "death" | "ring" | "splash", x: number, y: number): void {
    if (this.host.reduceMotion || !this.host.showParticles) return;
    const spec = {
      dust: { n: 6, color: 0xb3a080, speed: 80, life: 0.35, size: 6, gravity: 100, up: true },
      dustBig: { n: 14, color: 0xc8b090, speed: 160, life: 0.5, size: 8, gravity: 200, up: true },
      sparkle: { n: 18, color: 0xffd900, speed: 260, life: 0.6, size: 7, gravity: 0, up: false },
      death: { n: 30, color: 0xff4d4d, speed: 340, life: 0.8, size: 9, gravity: 300, up: false },
      ring: { n: 36, color: 0x4de666, speed: 420, life: 0.7, size: 8, gravity: 0, up: false },
      splash: { n: 24, color: 0x80ccff, speed: 300, life: 0.6, size: 7, gravity: 600, up: true },
    }[kind];
    for (let i = 0; i < spec.n; i++) {
      const a = kind === "ring" ? (i / spec.n) * Math.PI * 2 : spec.up ? -Math.PI * (0.1 + 0.8 * Math.random()) : Math.random() * Math.PI * 2;
      const s = kind === "ring" ? spec.speed : spec.speed * (0.4 + 0.6 * Math.random());
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: spec.life, max: spec.life, color: spec.color, size: spec.size, gravity: spec.gravity });
    }
    if (this.particles.length > 600) this.particles.splice(0, this.particles.length - 600);
  }

  floatText(x: number, y: number, text: string, color: string, size = 40, pop = false): void {
    const t = this.add
      .text(x, y, text, { fontFamily: "system-ui, sans-serif", fontStyle: "bold", fontSize: `${size}px`, color, stroke: "#050514", strokeThickness: 8 })
      .setOrigin(0.5)
      .setDepth(100001);
    this.floaters.push({ text: t, life: 1.0, max: 1.0, vy: -90, scaleFrom: pop ? 1.6 : 1 });
  }

  get currentTier(): number {
    return this.skyTier;
  }
}
