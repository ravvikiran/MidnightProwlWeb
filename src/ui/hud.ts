import { MAX_LIVES_SHOWN } from "../sim/constants";
import type { HudInfo } from "../sim/world";
import { $, formatNumber, formatTime, h } from "./dom";

export interface HudState {
  score: number;
  best: number;
  lives: number;
  tierName: string;
  dailyIcon: string;
  dailyName: string;
  dailyCurrent: number;
  dailyTarget: number;
  dailyDone: boolean;
  streak: number;
  comboCount: number;
  comboFraction: number;
  comboWarning: boolean;
  comboMultiplier: number;
  info: HudInfo;
  reduceMotion: boolean;
}

/** HTML HUD over the canvas. Updates only the text that changed. */
export class Hud {
  private readonly root = $("hud");
  private readonly el: Record<string, HTMLElement> = {};
  private last = new Map<string, string>();
  private shownScore = 0;

  constructor(onPause: () => void) {
    const e = this.el;
    e.score = h("div", { class: "hud-score", "aria-label": "Score" });
    e.best = h("span", { class: "muted small" });
    e.daily = h("span", { class: "small" });
    e.dailyBar = h("i");
    e.streak = h("span", { class: "small" });
    e.lives = h("div", { class: "love", role: "status" });
    e.tier = h("div", { class: "muted small" });
    e.combo = h("div", { class: "gold", style: "font-weight:800" });
    e.comboBar = h("div", { class: "bar hud-combo-bar" }, h("i"));
    e.mult = h("div", { class: "small" });
    e.objective = h("span");
    e.air = h("div", { class: "bar hud-air" }, h("i"));
    e.center = h("div", { class: "hud-box hud-center", "aria-live": "off" }, e.combo, e.comboBar, e.mult);
    e.objBox = h("div", { class: "hud-objective" }, e.objective, e.air);
    this.root.replaceChildren(
      h("div", { class: "hud-box hud-left" }, e.score, h("div", { class: "row", style: "gap:6px" }, e.best, e.streak), h("div", { class: "hud-daily" }, e.daily, h("div", { class: "bar" }, e.dailyBar))),
      e.center,
      h("div", { class: "hud-box hud-right" }, e.lives, e.tier),
      h("button", { class: "hud-pause", type: "button", "aria-label": "Pause", title: "Pause (Esc)", onclick: () => onPause() }, "⏸"),
      e.objBox,
    );
  }

  show(on: boolean): void {
    this.root.hidden = !on;
  }

  private set(key: string, value: string, prop: "text" | "width" | "aria" = "text"): void {
    const id = `${key}:${prop}`;
    if (this.last.get(id) === value) return;
    this.last.set(id, value);
    const el = this.el[key];
    if (!el) return;
    if (prop === "text") el.textContent = value;
    else if (prop === "width") el.style.width = value;
    else el.setAttribute("aria-label", value);
  }

  update(s: HudState, dt: number): void {
    // Score counts up quickly; under reduced motion it shows the value directly.
    if (s.reduceMotion || s.score < this.shownScore) this.shownScore = s.score;
    else this.shownScore = Math.min(s.score, this.shownScore + Math.max(1, (s.score - this.shownScore) * Math.min(1, dt * 10)));
    this.set("score", formatNumber(Math.round(this.shownScore)));
    this.set("best", `Best ${formatNumber(s.best)}`);
    this.set("streak", `🔥 ${s.streak}`);
    this.set("daily", s.dailyDone ? `${s.dailyIcon} Daily done ✓` : `${s.dailyIcon} ${s.dailyName} ${s.dailyCurrent}/${s.dailyTarget}`);
    this.set("dailyBar", `${s.dailyDone ? 100 : Math.round((s.dailyCurrent / Math.max(1, s.dailyTarget)) * 100)}%`, "width");
    const hearts = Math.min(s.lives, MAX_LIVES_SHOWN);
    this.set("lives", s.lives > 5 ? `❤️ × ${s.lives}` : "❤️".repeat(Math.max(0, hearts)) || "—");
    this.set("lives", `${s.lives} ${s.lives === 1 ? "life" : "lives"} left`, "aria");
    this.set("tier", s.tierName);
    const comboOn = s.comboCount >= 2;
    this.el.center!.hidden = !comboOn;
    if (comboOn) {
      this.set("combo", `${s.comboCount}× COMBO`);
      this.set("mult", `×${s.comboMultiplier.toFixed(1)} points`);
      (this.el.comboBar!.firstChild as HTMLElement).style.width = `${Math.round(s.comboFraction * 100)}%`;
      this.el.comboBar!.classList.toggle("warn", s.comboWarning);
    }
    const o = s.info.objective;
    this.el.objBox!.hidden = !o;
    if (o) {
      const time = s.info.timeLeft !== undefined ? ` · Bonus ${formatTime(s.info.timeLeft)}` : "";
      this.set("objective", `${o.label} ${o.done}/${o.total}${time}`);
    }
    const air = s.info.air;
    this.el.air!.hidden = air === undefined;
    if (air !== undefined) {
      (this.el.air!.firstChild as HTMLElement).style.width = `${Math.round(air * 100)}%`;
      this.el.air!.classList.toggle("low", air < 0.25);
      this.set("air", `Air ${Math.round(air * 100)}%`, "aria");
    }
  }
}
