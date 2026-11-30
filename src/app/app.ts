import { Leaderboard } from "../core/leaderboard";
import { SaveStore } from "../core/save";
import { browserKV } from "../core/storage";
import type { PlayScene, SceneHost } from "../render/scene";
import { ROOM_NAMES, STEP, type RoomId, type Tier } from "../sim/constants";
import type { SimEvent } from "../sim/events";
import { mulberry32 } from "../sim/rng";
import { type SessionEvent, Session } from "../sim/session";
import { TutorialWorld } from "../sim/tutorial";
import type { RoomWorld, World } from "../sim/world";
import { type WorldKind, createRoom, createWorld, randomRoom } from "../sim/worlds";
import { banner, clearBanners, toast } from "../ui/dom";
import { Hud } from "../ui/hud";
import * as screens from "../ui/screens";
import { TouchControls } from "../ui/touch";
import { Audio, HAPTIC, type MusicKey, vibrate } from "./audio";
import { Input, type UiCommand } from "./input";

export type Mode = "boot" | "title" | "registration" | "tutorial" | "hub" | "room" | "love" | "gameover" | "leaderboard";

const PLAY_MODES: ReadonlySet<Mode> = new Set(["tutorial", "hub", "room", "love"]);
const MAX_STEPS_PER_FRAME = 5;
const FADE_MS = 200;

const OBJECTIVE_HINT: Record<RoomId, string> = {
  cheese: "Catch 4 mice. Stand under a hole and press Action to pounce.",
  library: "Grab the 3 plants on the bookcase. Mind the spider!",
  kennel: "Drink from every bowl (Action). Don't wake the dogs!",
  aquarium: "Jump into the bowl and eat 12 fish. Surface for air!",
  aviary: "Push the cage off the table, then catch the bird.",
};

export interface GameOverInfo {
  score: number;
  highScore: number;
  newHigh: boolean;
  firstScore: boolean;
  rank: number;
  tierName: string;
  stats: Session["stats"];
}

/** The game: owns the state machine, the simulation clock and all presentation side effects. */
export class App implements SceneHost {
  readonly store: SaveStore;
  readonly leaderboard: Leaderboard;
  readonly session: Session;
  readonly input = new Input();
  readonly audio: Audio;
  readonly hud: Hud;
  readonly touch: TouchControls;
  scene: PlayScene | null = null;
  world: World | null = null;
  mode: Mode = "boot";
  paused = false;
  lastGameOver: GameOverInfo | null = null;
  private acc = 0;
  private freezeUntil = 0;
  private slowmo = { from: 1, start: 0, active: false };
  private transitioning = false;
  private queued: { key: string; run: () => void } | null = null;
  private rng = mulberry32((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0);
  private tutorialSeen = "";
  private handledWorld: World | null = null;
  private readonly fade = document.getElementById("fade") as HTMLElement;

  constructor(private readonly assetBase: string) {
    const kv = browserKV();
    this.store = new SaveStore(kv);
    this.leaderboard = new Leaderboard(kv);
    this.session = new Session(this.store.data);
    const s = this.store.settings;
    if (!s.reduce_motion_initialised) {
      s.reduce_motion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
      s.reduce_motion_initialised = true;
    }
    this.applyReduceMotion();
    this.audio = new Audio(`${assetBase}`, s.sfx_volume, s.music_volume);
    this.hud = new Hud(() => this.pause());
    this.touch = new TouchControls(this.input, s.joystick_opacity);
    this.input.onCommand((c) => this.onCommand(c));
    this.input.onKindChange(() => screens.refreshPrompts(this));
    document.documentElement.dataset["input"] = this.input.kind;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.inGameplay && !this.paused) this.pause();
    });
    this.session.startVisit();
    this.save();
  }

  // --- SceneHost ---------------------------------------------------------------

  get tier(): Tier {
    return this.mode === "title" || this.mode === "boot" ? 0 : this.session.tier;
  }
  get reduceMotion(): boolean {
    return this.store.settings.reduce_motion;
  }
  get showParticles(): boolean {
    return this.store.settings.show_particles;
  }
  get shakeEnabled(): boolean {
    return this.store.settings.screen_shake_enabled;
  }

  sceneReady(scene: PlayScene): void {
    this.scene = scene;
    if (this.mode === "boot") {
      this.showTitle();
      const notice = this.store.consumeNotice();
      if (notice === "restored_backup") toast("Your save was damaged, so we restored the last good copy.", "warning");
      else if (notice === "reset") toast("We couldn't read your save, so you're starting fresh.", "warning");
    }
  }

  get inGameplay(): boolean {
    return PLAY_MODES.has(this.mode);
  }

  frame(dt: number): void {
    this.input.pollGamepad();
    this.input.gameplayActive = this.inGameplay && !this.paused && !this.transitioning;
    const w = this.world;
    if (w && this.input.gameplayActive && !w.finished && performance.now() >= this.freezeUntil) {
      this.acc += dt * this.timeScale();
      let steps = 0;
      while (this.acc >= STEP && steps < MAX_STEPS_PER_FRAME) {
        this.acc -= STEP;
        steps += 1;
        w.step(this.input.poll());
        if (this.mode !== "tutorial") this.session.update(STEP);
        this.handleSimEvents(w.events.drain());
        this.handleSessionEvents(this.session.drain());
        if (w.finished) break;
        if (performance.now() < this.freezeUntil) break;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.acc = 0; // too far behind: drop time instead of spiralling
    } else {
      this.input.clearLatched();
    }
    // Outcomes can also be set outside a step (Skip tutorial, test hooks): handle each once.
    if (w && w.finished && this.handledWorld !== w && !this.transitioning) {
      this.handledWorld = w;
      this.handleOutcome(w);
    }
    this.updateOverlays(dt);
  }

  /** Slow motion 0.5 → 1.0 over 0.8 s of real time after a level up. */
  private timeScale(): number {
    if (!this.slowmo.active) return 1;
    const t = (performance.now() - this.slowmo.start) / 800;
    if (t >= 1) {
      this.slowmo.active = false;
      return 1;
    }
    return 0.5 + 0.5 * t;
  }

  private freeze(seconds: number): void {
    this.freezeUntil = Math.max(this.freezeUntil, performance.now() + seconds * 1000);
  }

  // --- presentation per frame -------------------------------------------------------

  private updateOverlays(dt: number): void {
    const playing = this.inGameplay && this.mode !== "tutorial";
    this.hud.show(playing && !this.paused);
    if (playing) {
      const s = this.session;
      const c = s.combo;
      this.hud.update(
        {
          score: s.score,
          best: s.highScore,
          lives: s.lives,
          tierName: s.tierName,
          dailyIcon: s.daily.icon,
          dailyName: s.daily.name,
          dailyCurrent: s.dailyCurrent,
          dailyTarget: s.dailyTarget,
          dailyDone: s.dailyDone,
          streak: s.streak,
          comboCount: c.count,
          comboFraction: c.fraction,
          comboWarning: c.warning,
          comboMultiplier: c.multiplier,
          info: this.world?.hud() ?? {},
          reduceMotion: this.reduceMotion,
        },
        dt,
      );
    }
    const touchOn = this.input.kind === "touch" && this.inGameplay && !this.paused && !this.transitioning;
    if (this.world instanceof TutorialWorld) {
      const step = this.world.current;
      this.touch.show(touchOn && step.showControls, step.showAction === true);
      this.touch.highlight(step.highlight ?? null);
      const key = `${this.world.stage}|${this.world.successText ?? ""}|${this.input.kind}`;
      if (key !== this.tutorialSeen) {
        this.tutorialSeen = key;
        screens.updateTutorial(this, this.world);
      }
    } else {
      this.touch.show(touchOn, this.world?.usesAction === true);
      this.touch.highlight(null);
    }
  }

  // --- navigation ---------------------------------------------------------------------

  /**
   * Screen changes go through here. A change requested during a transition is queued;
   * duplicates are dropped and a queued Game Over can't be replaced (spec §14.2).
   */
  private go(key: string, run: () => void): void {
    if (this.transitioning) {
      if (this.queued?.key === key || this.queued?.key === "gameover") return;
      this.queued = { key, run };
      return;
    }
    this.transitioning = true;
    this.fade.classList.add("on");
    window.setTimeout(() => {
      clearBanners();
      this.paused = false;
      run();
      this.acc = 0;
      this.input.clearLatched();
      this.fade.classList.remove("on");
      window.setTimeout(() => {
        this.transitioning = false;
        const q = this.queued;
        this.queued = null;
        if (q) this.go(q.key, q.run);
      }, FADE_MS);
    }, FADE_MS);
  }

  private music(key: MusicKey): void {
    this.audio.playMusic(key);
  }

  showTitle(): void {
    const first = this.mode === "boot";
    const run = (): void => {
      this.world = null;
      this.mode = "title";
      this.music("title");
      screens.title(this);
    };
    if (first) run();
    else this.go("title", run);
  }

  /** Title "Play": first visit goes through registration and the tutorial. */
  play(): void {
    if (this.mode !== "title") return;
    this.uiSound();
    if (!this.leaderboard.registered) this.go("registration", () => {
      this.mode = "registration";
      screens.registration(this);
    });
    else if (!this.store.settings.tutorial_completed) this.startTutorial();
    else this.newGame();
  }

  registered(): void {
    if (this.mode !== "registration") return;
    if (!this.store.settings.tutorial_completed) this.startTutorial();
    else this.newGame();
  }

  startTutorial(): void {
    this.go("tutorial", () => {
      this.mode = "tutorial";
      this.world = new TutorialWorld(0, this.rng);
      this.tutorialSeen = "";
      this.music("title");
      screens.tutorial(this);
    });
  }

  newGame(): void {
    this.go("newgame", () => {
      this.session.newGame();
      this.enterHubNow();
    });
  }

  private enterHubNow(): void {
    this.mode = "hub";
    this.world = createWorld("hub", this.session.tier, this.rng, this.session.feliciaActive);
    screens.clear();
    this.music("alleyway");
    if (this.session.feliciaActive) banner("Felicia is calling!", "Find the pink window 💕", "💕", 2);
  }

  enterHub(): void {
    this.go("hub", () => this.enterHubNow());
  }

  private enterRoom(room: RoomId): void {
    this.go("room", () => {
      this.mode = "room";
      this.world = createRoom(room, this.session.tier, this.rng);
      screens.clear();
      this.music("minigame");
      banner(ROOM_NAMES[room], OBJECTIVE_HINT[room], "", 2.5);
    });
  }

  private enterLove(): void {
    this.go("love", () => {
      this.mode = "love";
      this.world = createWorld("love", this.session.tier, this.rng);
      screens.clear();
      this.music("love_game");
      banner("The Love Game", "Climb the hearts to Felicia. Action drops your gift for a rival cat.", "💕", 2.5);
    });
  }

  private gameOver(): void {
    this.go("gameover", () => {
      const s = this.session;
      const { newHigh, firstScore } = s.endGame();
      this.handleSessionEvents(s.drain());
      const rank = this.leaderboard.submit(s.score, s.tierName);
      this.save();
      this.lastGameOver = { score: s.score, highScore: this.store.data.high_score, newHigh, firstScore, rank, tierName: s.tierName, stats: { ...s.stats } };
      this.mode = "gameover";
      this.world = null;
      this.music("game_over");
      screens.gameOver(this, this.lastGameOver);
    });
  }

  showLeaderboard(): void {
    const from = this.mode;
    this.uiSound();
    this.go("leaderboard", () => {
      this.mode = "leaderboard";
      screens.leaderboard(this, () => {
        if (from === "gameover" && this.lastGameOver) {
          this.go("gameover-back", () => {
            this.mode = "gameover";
            screens.gameOver(this, this.lastGameOver as GameOverInfo, true);
          });
        } else this.showTitle();
      });
    });
  }

  pause(): void {
    if (!this.inGameplay || this.paused || this.transitioning) return;
    this.paused = true;
    this.input.releaseAll();
    this.uiSound();
    screens.pause(this);
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.input.clearLatched();
    if (this.mode === "tutorial" && this.world instanceof TutorialWorld) screens.tutorial(this);
    else screens.clear();
    this.tutorialSeen = "";
  }

  restart(): void {
    this.newGame();
  }

  quitToTitle(): void {
    this.showTitle();
  }

  setReduceMotion(on: boolean): void {
    this.store.settings.reduce_motion = on;
    this.applyReduceMotion();
    this.save();
  }

  private applyReduceMotion(): void {
    document.documentElement.classList.toggle("reduce-motion", this.store.settings.reduce_motion);
  }

  save(): void {
    if (!this.store.save()) {
      if (!this.saveWarned) toast("Progress can't be saved in this browser (storage is full or blocked).", "error");
      this.saveWarned = true;
    }
  }
  private saveWarned = false;

  uiSound(): void {
    this.audio.play("ui_click", 0.6);
  }

  private onCommand(cmd: UiCommand): void {
    if (this.transitioning) return;
    if (this.paused) {
      if (cmd === "pause" || cmd === "back") this.resume();
      else screens.command(this, cmd);
      return;
    }
    if (this.inGameplay) {
      if (cmd === "pause" || cmd === "back") this.pause();
      else if (cmd === "confirm" && this.world instanceof TutorialWorld) this.world.advance();
      return;
    }
    screens.command(this, cmd);
  }

  // --- simulation feedback -------------------------------------------------------------------

  // --- hooks for automated browser tests (window.__mp) -------------------------------------

  debugEnter(kind: WorldKind): void {
    this.go(`debug-${kind}`, () => {
      this.mode = kind === "hub" || kind === "love" || kind === "tutorial" ? kind : "room";
      this.world = createWorld(kind, this.session.tier, this.rng, this.session.feliciaActive);
      if (kind === "tutorial") screens.tutorial(this);
      else screens.clear();
    });
  }

  debugLoseLife(): void {
    if (!this.world) return;
    this.world.outcome = { type: "lifeLost" };
  }

  private haptic(p: number | readonly number[]): void {
    vibrate(this.store.settings.haptic_enabled, p);
  }

  private handleSimEvents(events: SimEvent[]): void {
    const fx = this.scene;
    for (const e of events) {
      switch (e.type) {
        case "jump":
          this.audio.play("jump", 0.7);
          if (this.mode !== "tutorial") this.session.jumped();
          break;
        case "land":
          if (e.speed > 400) {
            fx?.burst("dustBig", e.x, e.y);
            fx?.shake("small");
            this.haptic(HAPTIC.light);
            this.audio.play("land", 0.8);
          } else if (e.speed > 200) {
            fx?.burst("dust", e.x, e.y);
            this.audio.play("land", 0.5);
          }
          break;
        case "hurt":
          this.audio.play("hurt");
          fx?.shake("small");
          fx?.damageVignette();
          this.haptic(HAPTIC.medium);
          if (this.mode !== "tutorial") this.session.damaged();
          break;
        case "die":
          this.audio.play("meow_death");
          fx?.shake("heavy");
          fx?.flash(0xff3333, 150);
          fx?.damageVignette();
          fx?.burst("death", e.x, e.y);
          this.freeze(0.08);
          this.haptic(HAPTIC.death);
          if (this.mode !== "tutorial") this.session.died(e.cause);
          break;
        case "catch":
          if (e.what === "mouse") {
            this.audio.play("catch_mouse");
            this.session.mouseCaught(e.x, e.y);
          } else this.audio.play(e.what === "fish" ? "splash" : "catch_mouse", 0.8);
          fx?.flash(0xffffff, 80);
          fx?.burst("sparkle", e.x, e.y);
          fx?.shake("small");
          this.freeze(0.04);
          this.haptic(HAPTIC.light);
          break;
        case "objective":
          if (this.world && "room" in this.world && (this.world as RoomWorld).room !== "cheese") {
            this.audio.play("ui_confirm", 0.8);
            fx?.burst("sparkle", e.x, e.y);
          }
          fx?.floatText(e.x, e.y - 50, `${e.done}/${e.total}`, "#4de666", 36);
          break;
        case "sfx":
          this.audio.play(e.name);
          break;
        case "splash":
          this.audio.play("splash");
          fx?.burst("splash", e.x, e.y);
          break;
        case "dogBark":
          this.audio.play("dog_bark", 0.8);
          break;
        case "broomSweep":
          this.audio.play("broom_sweep", 0.4);
          break;
        case "knockedDown":
          fx?.shake("medium");
          this.haptic(HAPTIC.medium);
          break;
        case "giftDelivered":
          fx?.burst("sparkle", e.x, e.y);
          fx?.floatText(e.x, e.y - 40, "Gift delivered! ×2", "#ff8cc6", 36);
          this.audio.play("powerup", 0.8);
          break;
        case "windowOpened":
          break;
      }
    }
  }

  private handleSessionEvents(events: SessionEvent[]): void {
    const fx = this.scene;
    const combos = this.store.settings.show_combo_effects;
    let dirty = false;
    for (const e of events) {
      switch (e.type) {
        case "scorePop":
          fx?.floatText(e.x, e.y, `+${e.amount}`, "#ffd900", 40);
          break;
        case "comboText":
          if (combos) fx?.floatText(e.x, e.y - 30, `${e.count}× Combo!`, "#ffb333", 32);
          break;
        case "comboMilestone":
          if (combos) {
            fx?.floatText(960, 380, e.label, "#ffd900", 72, true);
            fx?.shake(Math.min(Math.max(2 * e.count, 2), 12), 100);
            fx?.flash(0xffb333, 150);
          }
          break;
        case "achievement":
          banner(e.def.name, e.def.description, e.def.icon || "🏆");
          this.audio.play("achievement");
          dirty = true;
          break;
        case "dailyComplete":
          banner("Daily challenge complete!", `${e.challenge.name}: +${e.reward} points`, "📅");
          dirty = true;
          break;
        case "levelUp": {
          fx?.flash(0xffd900, 150);
          fx?.shake("medium");
          const p = this.world?.player;
          if (p) fx?.burst("ring", p.x, p.y);
          this.slowmo = { from: 0.5, start: performance.now(), active: true };
          this.haptic(HAPTIC.success);
          this.audio.play("powerup", 0.8);
          break;
        }
        case "lifeGained": {
          const p = this.world?.player;
          fx?.floatText(p?.x ?? 960, (p?.y ?? 540) - 70, "+1 ❤️", "#ff8cc6", 44, true);
          break;
        }
      }
    }
    if (dirty) this.save();
  }

  private handleOutcome(w: World): void {
    const o = w.outcome;
    switch (o.type) {
      case "none":
        return;
      case "lifeLost": {
        const over = this.session.loseLife();
        this.save();
        if (over) this.gameOver();
        else {
          toast(`${this.session.lives} ${this.session.lives === 1 ? "life" : "lives"} left`, "warning", "❤️");
          this.enterHub();
        }
        return;
      }
      case "roomComplete": {
        const before = this.session.score;
        this.session.roomCompleted(o.room, o.seconds, o.flawless);
        this.handleSessionEvents(this.session.drain());
        this.save();
        this.haptic(HAPTIC.success);
        const gained = this.session.score - before;
        this.go("hub", () => {
          this.enterHubNow();
          banner(`${ROOM_NAMES[o.room]} complete!`, `+${gained} points${o.flawless ? " · Flawless!" : ""} · Felicia is calling 💕`, "🎉", 2.5);
        });
        return;
      }
      case "enterWindow":
        this.audio.play("ui_confirm", 0.8);
        if (o.felicia) this.enterLove();
        else this.enterRoom(randomRoom(this.rng));
        return;
      case "loveWon":
        this.session.loveWon(o.doubled);
        this.handleSessionEvents(this.session.drain());
        this.save();
        this.go("hub", () => {
          this.enterHubNow();
          banner("You won Felicia's heart! 💕", `+${o.doubled ? 2000 : 1000} points · +1 life · Now: ${this.session.tierName}`, "💖", 3);
        });
        return;
      case "loveFailed":
        toast("Knocked off the hearts! Back to the alley.", "warning", "💔");
        this.enterHub();
        return;
      case "tutorialDone":
        this.store.settings.tutorial_completed = true;
        this.save();
        this.newGame();
        return;
    }
  }
}
