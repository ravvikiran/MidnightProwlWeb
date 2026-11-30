/** Tiny DOM helpers: no framework needed for a handful of screens. */

type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | EventListener | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "class") el.className = String(v);
    else if (k === "text") el.textContent = String(v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === "string" || typeof c === "number" ? String(c) : c);
  }
  return el;
}

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
};

export type ToastKind = "info" | "success" | "warning" | "error";
const TOAST_ICON: Record<ToastKind, string> = { info: "ℹ️", success: "✅", warning: "⚠️", error: "⛔" };

let toastTimer = 0;

/** One toast at a time; icon + colour; polite (errors assertive); longer text stays longer. */
export function toast(message: string, kind: ToastKind = "info", icon?: string): void {
  const host = $("toasts");
  host.replaceChildren();
  host.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
  host.append(h("div", { class: `toast ${kind}`, role: kind === "error" ? "alert" : "status" }, h("span", { class: "icon", "aria-hidden": "true" }, icon ?? TOAST_ICON[kind]), h("span", {}, message)));
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => host.replaceChildren(), 2200 + message.length * 45);
}

let bannerQueue: { title: string; sub: string; icon: string; hold: number }[] = [];
let bannerBusy = false;
let bannerGen = 0; // bumped by clearBanners() so timers from cleared banners do nothing

/** Slide-in banner (achievements, level up, room name). Queued so they never overlap. */
export function banner(title: string, sub = "", icon = "", hold = 2.5): void {
  bannerQueue.push({ title, sub, icon, hold });
  if (!bannerBusy) nextBanner();
}

export function clearBanners(): void {
  bannerQueue = [];
  bannerGen += 1;
  document.querySelectorAll(".banner").forEach((b) => b.remove());
  bannerBusy = false;
}

function nextBanner(): void {
  const b = bannerQueue.shift();
  if (!b) {
    bannerBusy = false;
    return;
  }
  bannerBusy = true;
  const el = h(
    "div",
    { class: "banner", role: "status" },
    h("div", { class: "banner-title" }, b.icon ? `${b.icon} ${b.title}` : b.title),
    b.sub ? h("div", { class: "small" }, b.sub) : null,
  );
  $("stage").append(el);
  const gen = bannerGen;
  window.setTimeout(() => {
    if (gen !== bannerGen) return;
    el.classList.add("leaving");
    window.setTimeout(() => {
      el.remove();
      if (gen === bannerGen) nextBanner();
    }, 300);
  }, b.hold * 1000);
}

/** "Tap again to confirm" behaviour for destructive buttons (3 s window). */
export function confirmButton(label: string, confirmLabel: string, onConfirm: () => void, extraClass = ""): HTMLButtonElement {
  let armed = 0;
  const btn = h("button", { class: `danger-btn ${extraClass}`.trim(), type: "button" }, label);
  btn.addEventListener("click", () => {
    if (armed) {
      window.clearTimeout(armed);
      armed = 0;
      onConfirm();
      return;
    }
    btn.textContent = confirmLabel;
    btn.classList.add("confirming");
    armed = window.setTimeout(() => {
      armed = 0;
      btn.textContent = label;
      btn.classList.remove("confirming");
    }, 3000);
  });
  return btn;
}

export const formatNumber = (n: number): string => Math.floor(n).toLocaleString("en-US");

export function formatTime(seconds: number): string {
  const s = Math.floor(seconds);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}
