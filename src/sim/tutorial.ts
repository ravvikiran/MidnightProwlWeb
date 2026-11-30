import { PLAYER, STEP, type Tier } from "./constants";
import { bodyRect, ledge, overlaps, rect } from "./physics";
import type { InputState } from "./player";
import type { Rng } from "./rng";
import { type Drawable, World } from "./world";

export type TutorialGoal = "" | "move" | "jump_standing" | "jump_running" | "ledge" | "enter_window" | "action";

export interface TutorialStepData {
  title: string;
  description: string;
  /** Prompt; a leading "Tap" is re-worded for keyboard / gamepad by the UI. */
  action: string;
  showControls: boolean;
  showAction?: boolean;
  goal: TutorialGoal;
  success?: string;
  /** Which on-screen control to highlight. */
  highlight?: "joystick" | "jump" | "action";
}

/** [src] scripts/scenes/tutorial.gd STEP_DATA. Copy kept; "Climbing & Hanging" became "Ledges" [web]. */
export const TUTORIAL_STEPS: readonly TutorialStepData[] = [
  {
    title: "Welcome to Midnight Prowl!",
    description: "You are Freddy, a scrappy stray cat on a quest for love.\nLet's learn the basics!",
    action: "Tap anywhere to continue",
    showControls: false,
    goal: "",
  },
  {
    title: "Moving Around",
    description: "Use the joystick on the LEFT side of the screen\nto move Freddy left and right.",
    action: "Try moving left and right!",
    showControls: true,
    goal: "move",
    success: "Great moving!",
    highlight: "joystick",
  },
  {
    title: "Standing Jump",
    description: "Tap the JUMP button on the right side\nwhile standing still for a short hop.",
    action: "Try a standing jump!",
    showControls: true,
    goal: "jump_standing",
    success: "Nice hop!",
    highlight: "jump",
  },
  {
    title: "Running Jump",
    description: "Hold the joystick to run, then tap JUMP\nfor a longer, higher leap!",
    action: "Try a running jump!",
    showControls: true,
    goal: "jump_running",
    success: "Awesome leap!",
    highlight: "jump",
  },
  {
    title: "Ledges",
    description: "Jump up through a ledge or clothesline to land on top.\nHold DOWN to drop back through.",
    action: "Jump onto the ledge!",
    showControls: true,
    goal: "ledge",
    success: "You're on the ledge!",
  },
  {
    title: "Entering Windows",
    description: "Open windows glow blue. Jump INTO them\nwhile falling downward to enter a room.",
    action: "Jump into the open window!",
    showControls: true,
    goal: "enter_window",
    success: "You entered a window!",
  },
  {
    title: "Minigame Rooms",
    description:
      "Each window leads to a unique challenge:\n• Cheese Maze - Catch mice\n• Library - Dodge the spider\n• Kennel - Sneak past sleeping dogs\n• Aquarium - Swim and eat fish\n• Aviary - Free and catch the bird",
    action: "Tap to continue",
    showControls: false,
    goal: "",
  },
  {
    title: "Action Button",
    description: "In some rooms, an ACTION button appears.\nUse it to teleport, drink, or drop items.",
    action: "Try pressing the Action button!",
    showControls: true,
    showAction: true,
    goal: "action",
    success: "Action button works!",
    highlight: "action",
  },
  {
    title: "Watch Out for Hazards!",
    description:
      "🐕 Dogs = hurt on the street, deadly in rooms\n🧹 Brooms push you around\n🕷️ Spiders drop from above\n⚡ Eels zap underwater\n📦 Objects thrown from windows hurt!",
    action: "Tap to continue",
    showControls: false,
    goal: "",
  },
  {
    title: "The Love Game",
    description:
      "After completing a room, Felicia calls from a window!\nEnter her window for the bonus Love Game stage.\nReach the top to win her heart. 💕",
    action: "Tap to continue",
    showControls: false,
    goal: "",
  },
  {
    title: "You're Ready!",
    description: "Good luck out there, Freddy!\nRemember: explore, avoid hazards,\ncomplete rooms, and find Felicia!",
    action: "Tap to start playing!",
    showControls: false,
    goal: "",
  },
];

/** Practice yard layout [web]. */
export const TUTORIAL = {
  FLOOR: 900,
  SPAWN: { x: 300, y: 870 },
  LEDGE: { cx: 600, top: 820, w: 220 },
  STEP: { cx: 1050, top: 815, w: 180 },
  WINDOW: { x: 1250, y: 640, w: 80, h: 60 },
  SILL: { cx: 1250, top: 730, w: 180 },
  SUCCESS_PAUSE: 0.8,
} as const;

export class TutorialWorld extends World {
  readonly name = "Tutorial";
  readonly background = 0x0a0819;
  readonly music = "title";
  stage = 0;
  /** Set while the "✓ …" message shows; the next step starts when it runs out. */
  successText: string | null = null;
  private successTimer = 0;
  private moved = 0;
  private lastX: number;

  constructor(tier: Tier, rng: Rng) {
    super(tier, rng, TUTORIAL.SPAWN.x, TUTORIAL.SPAWN.y);
    const L = TUTORIAL.LEDGE;
    const S = TUTORIAL.STEP;
    const W = TUTORIAL.SILL;
    this.platforms = [
      rect(-200, TUTORIAL.FLOOR, 2320, 400, false, "floor"),
      ledge(L.cx, L.top, L.w, "ledge"),
      ledge(S.cx, S.top, S.w, "ledge"),
      ledge(W.cx, W.top, W.w, "sill"),
      rect(-40, 0, 40, 1080, false, "wall"),
      rect(1920, 0, 40, 1080, false, "wall"),
    ];
    this.lastX = this.player.x;
  }

  get current(): TutorialStepData {
    return TUTORIAL_STEPS[this.stage] as TutorialStepData;
  }

  get usesAction(): boolean {
    return this.current.showAction === true;
  }

  /** Tap / Enter / A on a read-only step. Ignored on practice steps. */
  advance(): void {
    if (this.finished || this.current.goal !== "" || this.successText) return;
    this.next();
  }

  skip(): void {
    if (!this.finished) this.outcome = { type: "tutorialDone" };
  }

  private next(): void {
    if (this.stage >= TUTORIAL_STEPS.length - 1) {
      this.outcome = { type: "tutorialDone" };
      return;
    }
    this.stage += 1;
    this.moved = 0;
    this.lastX = this.player.x;
  }

  private succeed(): void {
    this.successText = this.current.success ?? "Done!";
    this.successTimer = TUTORIAL.SUCCESS_PAUSE;
  }

  protected update(input: InputState): void {
    if (this.successText) {
      this.successTimer -= STEP;
      if (this.successTimer <= 0) {
        this.successText = null;
        this.next();
      }
      return;
    }
    const p = this.player;
    const events = this.events.peek();
    switch (this.current.goal) {
      case "move":
        this.moved += Math.abs(p.x - this.lastX);
        this.lastX = p.x;
        if (this.moved >= 200) this.succeed();
        break;
      case "jump_standing":
        if (events.some((e) => e.type === "jump") && !p.lastJumpWasRunning) this.succeed();
        break;
      case "jump_running":
        if (events.some((e) => e.type === "jump") && p.lastJumpWasRunning) this.succeed();
        break;
      case "ledge":
        if (p.body.onFloor && (p.body.floor?.tag === "ledge" || p.body.floor?.tag === "sill")) this.succeed();
        break;
      case "enter_window": {
        const W = TUTORIAL.WINDOW;
        if (p.body.vy > 0 && overlaps(bodyRect(p.body), { x: W.x - W.w / 2, y: W.y - W.h / 2, w: W.w, h: W.h })) {
          this.events.emit({ type: "sfx", name: "ui_confirm" });
          p.teleport(TUTORIAL.SPAWN.x, TUTORIAL.FLOOR - PLAYER.H / 2);
          p.enter("idle");
          this.succeed();
        }
        break;
      }
      case "action":
        if (input.action) this.succeed();
        break;
      case "":
        break;
    }
  }

  describe(): Drawable[] {
    const W = TUTORIAL.WINDOW;
    const d: Drawable[] = [
      { k: "rect", x: 0, y: 0, w: 1920, h: 1080, color: this.background },
      { k: "rect", x: 1100, y: 540, w: 300, h: 360, color: 0x40261a },
      { k: "rect", x: 0, y: TUTORIAL.FLOOR, w: 1920, h: 180, color: 0x1f1f1f },
      { k: "rect", x: W.x - W.w / 2, y: W.y - W.h / 2, w: W.w, h: W.h, color: 0x3a3a99 },
      { k: "rect", x: W.x - W.w / 2, y: W.y - W.h / 2, w: W.w, h: W.h, color: 0x80ccff, line: 4 },
      { k: "text", x: W.x, y: W.y - 60, text: "Window", size: 28, color: "#ebf0ff" },
    ];
    for (const p of this.platforms) {
      if (p.tag === "ledge" || p.tag === "sill") d.push({ k: "rect", x: p.x, y: p.y, w: p.w, h: 12, color: 0x8a6a4a });
    }
    d.push({ k: "text", x: TUTORIAL.LEDGE.cx, y: TUTORIAL.LEDGE.top - 30, text: "Ledge", size: 28, color: "#ebf0ff" });
    d.push(this.playerDrawable());
    return d;
  }
}
