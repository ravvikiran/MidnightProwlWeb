import type { Input } from "../app/input";
import { $, h } from "./dom";

const RADIUS = 56; // px the knob can travel

/**
 * On-screen joystick + JUMP / ACTION buttons, shown only for touch input.
 * The joystick appears where the thumb lands inside the left 35% × bottom 40% zone.
 */
export class TouchControls {
  private readonly root = $("touch");
  private readonly zone: HTMLElement;
  private readonly base: HTMLElement;
  private readonly knob: HTMLElement;
  readonly jump: HTMLButtonElement;
  readonly action: HTMLButtonElement;
  private stickId: number | null = null;
  private origin = { x: 0, y: 0 };

  constructor(private readonly input: Input, opacity: number) {
    this.knob = h("div", { class: "joy-knob" });
    this.base = h("div", { class: "joy-base", "aria-hidden": "true" }, this.knob);
    this.zone = h("div", { class: "joy-zone", "aria-label": "Movement joystick" }, this.base);
    this.jump = h("button", { class: "touch-btn touch-jump", type: "button", "aria-label": "Jump" }, "JUMP");
    this.action = h("button", { class: "touch-btn touch-action", type: "button", "aria-label": "Action" }, "ACTION");
    this.root.replaceChildren(this.zone, this.jump, this.action);
    this.root.style.opacity = String(Math.max(0.3, Math.min(1, opacity + 0.25)));
    this.restBase();

    this.zone.addEventListener("pointerdown", (e) => this.stickDown(e));
    this.zone.addEventListener("pointermove", (e) => this.stickMove(e));
    const up = (e: PointerEvent): void => this.stickUp(e);
    this.zone.addEventListener("pointerup", up);
    this.zone.addEventListener("pointercancel", up);
    this.zone.addEventListener("lostpointercapture", up);

    this.bindButton(this.jump, (down) => this.input.touchJump(down));
    this.bindButton(this.action, (down) => {
      if (down) this.input.touchAction();
    });
    window.addEventListener("resize", () => this.restBase());
  }

  private bindButton(btn: HTMLButtonElement, fn: (down: boolean) => void): void {
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      btn.classList.add("pressed");
      fn(true);
    });
    const release = (): void => {
      btn.classList.remove("pressed");
      fn(false);
    };
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointercancel", release);
    btn.addEventListener("lostpointercapture", release);
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  private restBase(): void {
    const r = this.zone.getBoundingClientRect();
    const x = Math.min(110, r.width / 2);
    const y = Math.max(r.height - 110, r.height / 2);
    this.placeBase(x, y);
  }

  private placeBase(x: number, y: number): void {
    this.origin = { x, y };
    this.base.style.left = `${x}px`;
    this.base.style.top = `${y}px`;
    this.knob.style.transform = "";
  }

  private stickDown(e: PointerEvent): void {
    if (this.stickId !== null) return;
    e.preventDefault();
    this.stickId = e.pointerId;
    this.zone.setPointerCapture(e.pointerId);
    const r = this.zone.getBoundingClientRect();
    this.placeBase(e.clientX - r.left, e.clientY - r.top);
    this.input.setTouchStick(0, 0);
  }

  private stickMove(e: PointerEvent): void {
    if (e.pointerId !== this.stickId) return;
    const r = this.zone.getBoundingClientRect();
    let dx = e.clientX - r.left - this.origin.x;
    let dy = e.clientY - r.top - this.origin.y;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.input.setTouchStick(dx / RADIUS, dy / RADIUS);
  }

  private stickUp(e: PointerEvent): void {
    if (e.pointerId !== this.stickId) return;
    this.stickId = null;
    this.input.setTouchStick(0, 0);
    this.restBase();
  }

  show(on: boolean, withAction: boolean): void {
    this.root.hidden = !on;
    this.action.hidden = !withAction;
    if (on) this.restBase();
    else {
      this.stickId = null;
      this.input.setTouchStickSilently(0, 0);
    }
  }

  highlight(which: "joystick" | "jump" | "action" | null): void {
    this.base.classList.toggle("highlight-ring", which === "joystick");
    this.jump.classList.toggle("highlight-ring", which === "jump");
    this.action.classList.toggle("highlight-ring", which === "action");
  }
}
