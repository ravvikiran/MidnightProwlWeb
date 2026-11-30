import { PLAYER } from "./constants";
import { type Body, type Platform, makeBody, moveBody } from "./physics";
import type { EventSink } from "./events";

/** One frame of player intent, already merged from keyboard, touch and gamepad. */
export interface InputState {
  x: number; // -1..1
  y: number; // -1 (up) .. 1 (down)
  jump: boolean; // pressed this step (edge)
  action: boolean; // pressed this step (edge)
  down: boolean; // held
  /** Jump button is held. Omitted means full-height jumps (tests, scripted input). */
  jumpHeld?: boolean;
}

export const NO_INPUT: InputState = { x: 0, y: 0, jump: false, action: false, down: false };

export type EmoteKind = "none" | "happy" | "eat" | "hurt" | "sleep" | "scared";
export interface Emote { kind: EmoteKind; time: number }
export type PlayerState = "idle" | "walk" | "run" | "jump" | "fall" | "swim" | "action" | "hurt" | "dead" | "held";

const moveToward = (v: number, target: number, maxDelta: number): number =>
  Math.abs(target - v) <= maxDelta ? target : v + Math.sign(target - v) * maxDelta;

/** Freddy. A direct port of scripts/player/freddy.gd (inline state machine, same constants). */
export class Player {
  readonly body: Body;
  state: PlayerState = "idle";
  facingRight = true;
  moveTime = 0;
  invulnerable = false;
  /** Set by worlds that need a "was this a running jump?" answer (tutorial). */
  lastJumpWasRunning = false;
  private hurtTimer = 0;
  private deadTimer = 0;
  private actionTimer = 0;
  private invulnTimer = 0;
  private jumpBuffer = 0;
  private downHeld = 0;
  private coyote = 0;
  private jumpAge = 0;
  /** Presentation only: seconds since landing (squash) and the current emote. */
  landSquash = 0;
  emote: Emote = { kind: "none", time: 0 };
  idleTime = 0;
  /** True once the death animation has finished: the world reports a lost life. */
  deathFinished = false;

  constructor(x: number, y: number, private readonly events: EventSink) {
    this.body = makeBody(x, y, PLAYER.W, PLAYER.H);
  }

  get x(): number { return this.body.x; }
  get y(): number { return this.body.y; }
  get alive(): boolean { return this.state !== "dead"; }
  /** Blink while invulnerable: 0.1 s on, 0.1 s off [src]. */
  get visible(): boolean { return !this.invulnerable || (this.invulnTimer % 0.2) >= 0.1; }

  step(dt: number, input: InputState, platforms: readonly Platform[]): void {
    if (input.jump) this.jumpBuffer = PLAYER.JUMP_BUFFER;
    const jump = this.jumpBuffer > 0;
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    // Drop through a one-way platform by holding Down.
    this.downHeld = input.down || input.y > 0.7 ? this.downHeld + dt : 0;
    const b = this.body;
    if (this.downHeld >= PLAYER.DROP_HOLD && b.onFloor && b.floor?.oneWay && this.state !== "swim") {
      b.dropping = b.floor;
      b.onFloor = false;
      this.downHeld = 0;
      if (this.state !== "dead") this.enter("fall");
    }

    if (this.body.onFloor) this.coyote = PLAYER.COYOTE;
    else this.coyote = Math.max(0, this.coyote - dt);
    this.landSquash = Math.max(0, this.landSquash - dt);
    if (this.emote.kind !== "none") {
      this.emote.time -= dt;
      if (this.emote.time <= 0) this.emote = { kind: "none", time: 0 };
    }
    this.idleTime = this.state === "idle" && input.x === 0 ? this.idleTime + dt : 0;
    switch (this.state) {
      case "idle": this.idle(dt, input, jump, platforms); break;
      case "walk": this.walk(dt, input, jump, platforms); break;
      case "run": this.run(dt, input, jump, platforms); break;
      case "jump": this.airborne(dt, input, platforms, PLAYER.AIR_ACCEL_RISING); break;
      case "fall": this.airborne(dt, input, platforms, PLAYER.AIR_ACCEL_FALLING); break;
      case "swim": this.swim(dt, input, platforms); break;
      case "action": this.action(dt, platforms); break;
      case "hurt": this.hurt(dt, platforms); break;
      case "dead": this.dead(dt, platforms); break;
      case "held": this.held(input, jump); break;
    }

    if (this.invulnerable) {
      this.invulnTimer -= dt;
      if (this.invulnTimer <= 0) this.invulnerable = false;
    }
    if (input.x > 0) this.facingRight = true;
    else if (input.x < 0) this.facingRight = false;
  }

  // --- states ---------------------------------------------------------------

  private idle(dt: number, input: InputState, jump: boolean, platforms: readonly Platform[]): void {
    const b = this.body;
    b.vx = 0;
    this.gravity(dt);
    moveBody(b, dt, platforms);
    this.moveTime = 0;
    if (jump) {
      this.doJump(false);
    } else if (input.x !== 0) {
      this.enter("walk");
    } else if (!b.onFloor) {
      this.enter("fall");
    }
  }

  private walk(dt: number, input: InputState, jump: boolean, platforms: readonly Platform[]): void {
    const b = this.body;
    this.gravity(dt);
    this.moveTime += dt;
    if (input.x === 0) {
      this.enter("idle");
      return;
    }
    b.vx = input.x * PLAYER.WALK;
    moveBody(b, dt, platforms);
    if (jump) {
      this.doJump(this.moveTime >= PLAYER.RUN_THRESHOLD, input.x);
    } else if (this.moveTime >= PLAYER.RUN_THRESHOLD) {
      this.enter("run");
    } else if (!b.onFloor) {
      this.enter("fall");
    }
  }

  private run(dt: number, input: InputState, jump: boolean, platforms: readonly Platform[]): void {
    const b = this.body;
    this.gravity(dt);
    this.moveTime += dt;
    if (input.x === 0) {
      this.enter("idle");
      return;
    }
    b.vx = input.x * PLAYER.RUN;
    moveBody(b, dt, platforms);
    if (jump) {
      this.doJump(true, input.x);
    } else if (!b.onFloor) {
      this.enter("fall");
    }
  }

  private airborne(dt: number, input: InputState, platforms: readonly Platform[], accel: number): void {
    const b = this.body;
    this.gravity(dt);
    if (input.x !== 0) b.vx = moveToward(b.vx, input.x * PLAYER.WALK, accel * dt);
    // Coyote time: a short grace to still jump after leaving a ledge.
    if (this.state === "fall" && this.coyote > 0 && this.jumpBuffer > 0 && b.vy >= 0 && !b.dropping) {
      this.doJump(Math.abs(b.vx) > PLAYER.WALK, Math.sign(b.vx));
      return;
    }
    this.jumpAge += dt;
    if (this.state === "jump" && input.jumpHeld === false && this.jumpAge >= PLAYER.JUMP_CUT_AFTER && b.vy < PLAYER.JUMP_CUT_VY) b.vy = PLAYER.JUMP_CUT_VY;
    const fallSpeed = b.vy;
    moveBody(b, dt, platforms);
    if (this.state === "jump") {
      if (b.vy > 0) this.enter("fall");
      else if (b.onCeiling) {
        b.vy = 0;
        this.enter("fall");
      }
      // Landed on a one-way ledge while still rising past its top edge.
      if (b.onFloor && this.state === "jump") this.land(fallSpeed, input);
      return;
    }
    if (b.onFloor) this.land(fallSpeed, input);
  }

  private land(fallSpeed: number, input: InputState): void {
    this.landSquash = Math.min(0.18, 0.06 + Math.max(0, fallSpeed) / 4000);
    this.events.emit({ type: "land", x: this.x, y: this.y + PLAYER.H / 2, speed: fallSpeed });
    this.enter(input.x !== 0 ? "walk" : "idle");
  }

  private swim(dt: number, input: InputState, platforms: readonly Platform[]): void {
    const b = this.body;
    const len = Math.hypot(input.x, input.y);
    if (len > 0.1) {
      const tx = (input.x / len) * PLAYER.SWIM_MAX;
      const ty = (input.y / len) * PLAYER.SWIM_MAX;
      const dx = tx - b.vx;
      const dy = ty - b.vy;
      const d = Math.hypot(dx, dy);
      const step = PLAYER.SWIM_ACCEL * dt;
      if (d <= step) { b.vx = tx; b.vy = ty; } else { b.vx += (dx / d) * step; b.vy += (dy / d) * step; }
    } else {
      b.vx *= PLAYER.SWIM_DRAG;
      b.vy *= PLAYER.SWIM_DRAG;
    }
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > PLAYER.SWIM_MAX) {
      b.vx = (b.vx / speed) * PLAYER.SWIM_MAX;
      b.vy = (b.vy / speed) * PLAYER.SWIM_MAX;
    }
    moveBody(b, dt, platforms);
  }

  private action(dt: number, platforms: readonly Platform[]): void {
    this.body.vx = 0;
    this.body.vy = 0;
    this.actionTimer -= dt;
    moveBody(this.body, dt, platforms);
    if (this.actionTimer <= 0) this.enter("idle");
  }

  private hurt(dt: number, platforms: readonly Platform[]): void {
    this.gravity(dt);
    this.hurtTimer -= dt;
    moveBody(this.body, dt, platforms);
    if (this.hurtTimer <= 0) {
      this.invulnerable = true;
      this.invulnTimer = PLAYER.INVULN_TIME;
      this.enter("idle");
    }
  }

  private dead(dt: number, platforms: readonly Platform[]): void {
    this.gravity(dt);
    this.deadTimer -= dt;
    moveBody(this.body, dt, platforms);
    if (this.deadTimer <= 0) this.deathFinished = true;
  }

  private held(input: InputState, jump: boolean): void {
    this.body.vx = 0;
    this.body.vy = 0;
    if (jump) this.doJump(false);
    else if (input.x !== 0) this.enter("fall");
  }

  // --- helpers ----------------------------------------------------------------

  private gravity(dt: number): void {
    const b = this.body;
    if (!b.onFloor) b.vy = Math.min(b.vy + PLAYER.GRAVITY * dt, PLAYER.MAX_FALL);
  }

  private doJump(running: boolean, dir = 0): void {
    const b = this.body;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.jumpAge = 0;
    this.enter("jump");
    b.vy = running ? PLAYER.RUN_JUMP : PLAYER.STAND_JUMP;
    if (running) b.vx = dir * PLAYER.RUN * PLAYER.RUN_JUMP_H_BOOST;
    b.onFloor = false;
    this.lastJumpWasRunning = running;
    this.events.emit({ type: "jump", x: this.x, y: this.y });
  }

  enter(state: PlayerState): void {
    this.state = state;
    if (state === "idle") this.moveTime = 0;
  }

  // --- public actions (called by worlds) -------------------------------------

  takeDamage(): boolean {
    if (this.invulnerable || this.state === "dead") return false;
    this.events.emit({ type: "hurt", x: this.x, y: this.y });
    this.setEmote("hurt", 1.0);
    this.hurtTimer = PLAYER.HURT_TIME;
    this.body.vx = this.facingRight ? -PLAYER.HURT_KNOCK_X : PLAYER.HURT_KNOCK_X;
    this.body.vy = PLAYER.HURT_KNOCK_Y;
    this.body.onFloor = false;
    this.enter("hurt");
    return true;
  }

  die(cause: string): boolean {
    if (this.state === "dead") return false;
    this.events.emit({ type: "die", x: this.x, y: this.y, cause });
    this.setEmote("scared", 1.0);
    this.deadTimer = PLAYER.DEAD_TIME;
    this.body.vx = 0;
    this.body.vy = PLAYER.DEAD_POP_Y;
    this.body.onFloor = false;
    this.enter("dead");
    return true;
  }

  /** Show a short expression above Freddy (and pick the matching pose). */
  setEmote(kind: EmoteKind, seconds: number): void {
    this.emote = { kind, time: seconds };
  }
  startAction(duration: number): void {
    this.actionTimer = duration;
    this.enter("action");
  }

  enterSwim(): void {
    this.enter("swim");
  }

  hold(x: number, y: number): void {
    this.body.x = x;
    this.body.y = y;
    this.body.vx = 0;
    this.body.vy = 0;
    this.enter("held");
  }

  teleport(x: number, y: number): void {
    this.body.x = x;
    this.body.y = y;
    this.body.vx = 0;
    this.body.vy = 0;
  }
}
