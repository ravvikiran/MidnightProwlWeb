import type { InputState } from "../sim/player";

export type InputKind = "keyboard" | "touch" | "gamepad";

/** UI-level commands, separate from gameplay intent. */
export type UiCommand = "confirm" | "pause" | "back" | "next" | "prev";

const LEFT = new Set(["ArrowLeft", "KeyA"]);
const RIGHT = new Set(["ArrowRight", "KeyD"]);
const UP = new Set(["ArrowUp", "KeyW"]);
const DOWN = new Set(["ArrowDown", "KeyS"]);
const JUMP = new Set(["Space", "ArrowUp", "KeyW"]);
const ACTION = new Set(["KeyE", "ShiftLeft", "ShiftRight"]);
const PAUSE = new Set(["Escape", "KeyP"]);
const GAME_KEYS = new Set([...LEFT, ...RIGHT, ...UP, ...DOWN, ...JUMP, ...ACTION, "Enter"]);

/** Gamepad standard mapping. */
const PAD = { A: 0, X: 2, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;

/**
 * Merges keyboard, touch and gamepad into one InputState per simulation step.
 * Button presses are latched until the next `poll()`, so a tap shorter than a frame still counts.
 */
export class Input {
  kind: InputKind;
  private held = new Set<string>();
  private jumpLatched = false;
  private actionLatched = false;
  private touchX = 0;
  private touchY = 0;
  private touchJumpHeld = false;
  private padPrev: boolean[] = [];
  private padJumpHeld = false;
  private padAxisX = 0;
  private padAxisY = 0;
  private padNavPrev = 0;
  private listeners: ((cmd: UiCommand) => void)[] = [];
  private kindListeners: ((k: InputKind) => void)[] = [];
  /** When false, gameplay keys are not captured (a text field has focus, a menu is up). */
  gameplayActive = false;

  constructor() {
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    this.kind = coarse ? "touch" : "keyboard";
    window.addEventListener("keydown", (e) => this.onKey(e, true));
    window.addEventListener("keyup", (e) => this.onKey(e, false));
    window.addEventListener("blur", () => this.releaseAll());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.releaseAll();
    });
    window.addEventListener("pointerdown", (e) => this.setKind(e.pointerType === "touch" || e.pointerType === "pen" ? "touch" : "keyboard"), { capture: true });
  }

  onCommand(fn: (cmd: UiCommand) => void): void {
    this.listeners.push(fn);
  }

  onKindChange(fn: (k: InputKind) => void): void {
    this.kindListeners.push(fn);
  }

  setKind(k: InputKind): void {
    if (k === this.kind) return;
    this.kind = k;
    document.documentElement.dataset["input"] = k;
    for (const fn of this.kindListeners) fn(k);
  }

  private emit(cmd: UiCommand): void {
    for (const fn of this.listeners) fn(cmd);
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    const target = e.target as HTMLElement | null;
    const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";
    if (down) this.setKind("keyboard");
    if (typing) return;
    if (down && !e.repeat) {
      if (PAUSE.has(e.code)) this.emit(e.code === "Escape" ? "back" : "pause");
      if (e.code === "Enter" || e.code === "NumpadEnter") {
        // A focused button handles its own Enter; don't also treat it as "confirm".
        if (target?.tagName !== "BUTTON") this.emit("confirm");
      }
    }
    if (!this.gameplayActive) return;
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (down) {
      if (!e.repeat && JUMP.has(e.code)) this.jumpLatched = true;
      if (!e.repeat && ACTION.has(e.code)) this.actionLatched = true;
      this.held.add(e.code);
    } else {
      this.held.delete(e.code);
    }
  }

  releaseAll(): void {
    this.held.clear();
    this.touchX = 0;
    this.touchY = 0;
    this.touchJumpHeld = false;
  }

  // --- touch (called by TouchControls) -------------------------------------

  setTouchStick(x: number, y: number): void {
    this.setKind("touch");
    this.touchX = Math.abs(x) < 0.2 ? 0 : Math.max(-1, Math.min(1, x));
    this.touchY = Math.max(-1, Math.min(1, y));
  }

  /** Reset the stick without marking touch as the active input. */
  setTouchStickSilently(x: number, y: number): void {
    this.touchX = x;
    this.touchY = y;
    this.touchJumpHeld = false;
  }

  touchJump(down: boolean): void {
    this.setKind("touch");
    if (down && !this.touchJumpHeld) this.jumpLatched = true;
    this.touchJumpHeld = down;
  }

  touchAction(): void {
    this.setKind("touch");
    this.actionLatched = true;
  }

  // --- gamepad ----------------------------------------------------------------

  /** Poll gamepads once per rendered frame. */
  pollGamepad(): void {
    const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
    const pad = Array.from(pads).find((p) => p !== null && p.connected) ?? null;
    if (!pad) {
      this.padJumpHeld = false;
      this.padAxisX = 0;
      this.padAxisY = 0;
      return;
    }
    const b = (i: number): boolean => pad.buttons[i]?.pressed === true;
    const was = (i: number): boolean => this.padPrev[i] === true;
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    let x = Math.abs(ax) > 0.3 ? ax : 0;
    let y = Math.abs(ay) > 0.3 ? ay : 0;
    if (b(PAD.LEFT)) x = -1;
    if (b(PAD.RIGHT)) x = 1;
    if (b(PAD.UP)) y = -1;
    if (b(PAD.DOWN)) y = 1;
    const any = x !== 0 || y !== 0 || pad.buttons.some((btn) => btn.pressed);
    if (any) this.setKind("gamepad");
    this.padAxisX = x;
    this.padAxisY = y;
    this.padJumpHeld = b(PAD.A);
    if (b(PAD.A) && !was(PAD.A)) {
      if (this.gameplayActive) this.jumpLatched = true;
      else this.emit("confirm");
    }
    if (b(PAD.X) && !was(PAD.X) && this.gameplayActive) this.actionLatched = true;
    if (b(PAD.START) && !was(PAD.START)) this.emit("pause");
    if (b(1) && !was(1) && !this.gameplayActive) this.emit("back");
    const nav = y > 0.5 || x > 0.5 ? 1 : y < -0.5 || x < -0.5 ? -1 : 0;
    if (!this.gameplayActive && nav !== 0 && nav !== this.padNavPrev) this.emit(nav > 0 ? "next" : "prev");
    this.padNavPrev = nav;
    this.padPrev = pad.buttons.map((btn) => btn.pressed);
  }

  // --- per step -----------------------------------------------------------------

  poll(): InputState {
    const h = (set: Set<string>): boolean => [...set].some((k) => this.held.has(k));
    let x = (h(RIGHT) ? 1 : 0) - (h(LEFT) ? 1 : 0);
    let y = (h(DOWN) ? 1 : 0) - (h(UP) ? 1 : 0);
    if (x === 0) x = this.touchX !== 0 ? this.touchX : this.padAxisX;
    if (y === 0) y = this.touchY !== 0 ? this.touchY : this.padAxisY;
    // Walking speed is digital in the original (joystick direction only).
    const digitalX = x > 0.2 ? 1 : x < -0.2 ? -1 : 0;
    const state: InputState = {
      x: digitalX,
      y,
      jump: this.jumpLatched,
      action: this.actionLatched,
      down: h(DOWN) || y > 0.7,
      jumpHeld: h(JUMP) || this.touchJumpHeld || this.padJumpHeld,
    };
    this.jumpLatched = false;
    this.actionLatched = false;
    return state;
  }

  /** Drop any presses made while gameplay wasn't running (menus, pause). */
  clearLatched(): void {
    this.jumpLatched = false;
    this.actionLatched = false;
  }
}
