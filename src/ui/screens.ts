import type { App, GameOverInfo } from "../app/app";
import type { UiCommand } from "../app/input";
import { SHARE_MESSAGES, type ShareResult, isValidEmail } from "../core/leaderboard";
import { ACHIEVEMENTS } from "../sim/achievements";
import { streakBonus } from "../sim/daily";
import { TUTORIAL_STEPS, type TutorialWorld } from "../sim/tutorial";
import { $, confirmButton, formatNumber, formatTime, h, toast } from "./dom";

let onBack: (() => void) | null = null;
let gameOverReadyAt = 0;

const root = (): HTMLElement => $("screens");

function mount(el: HTMLElement, focus?: HTMLElement | null): void {
  root().replaceChildren(el);
  // Initial focus per screen; `preventScroll` keeps phones from jumping.
  if (focus) window.setTimeout(() => focus.focus({ preventScroll: true }), 0);
}

export function clear(): void {
  root().replaceChildren();
  onBack = null;
}

/** "Tap" / "Press Enter" / "Press A", following the last input device. */
export function verb(app: App, touchWord = "Tap"): string {
  return app.input.kind === "touch" ? touchWord : app.input.kind === "gamepad" ? "Press A" : "Press Enter";
}

/** Re-word visible prompts when the player switches input device. */
export function refreshPrompts(app: App): void {
  document.querySelectorAll<HTMLElement>("[data-prompt]").forEach((el) => {
    const kind = el.dataset["prompt"];
    if (kind === "start") el.textContent = app.input.kind === "touch" ? "Tap Play to start" : `${verb(app)} to start`;
    if (kind === "again") el.textContent = `${verb(app, "Tap anywhere")} to play again`;
  });
}

const isButtonTarget = (e: Event): boolean => (e.target as HTMLElement | null)?.closest("button, a, input, label") != null;

// --- Title ---------------------------------------------------------------------------

export function title(app: App): void {
  onBack = null;
  const s = app.session;
  const d = s.daily;
  const lb = app.leaderboard;
  const unlocked = s.achievementsUnlocked;
  const freddy = h("img", { src: "assets/sprites/freddy/idle_0.png", alt: "Freddy the cat", width: 128, height: 128 });
  freddy.addEventListener("error", () => freddy.replaceWith(h("div", { style: "font-size:72px", role: "img", "aria-label": "Freddy the cat" }, "🐈‍⬛")));
  const play = h("button", { class: "primary", type: "button", onclick: () => app.play() }, "▶  Play");
  const dailyPct = s.dailyDone ? 100 : Math.round((s.dailyCurrent / Math.max(1, s.dailyTarget)) * 100);
  const bonus = streakBonus(s.streak);
  const el = h(
    "div",
    { class: "screen solid", role: "main", "aria-label": "Title" },
    h(
      "div",
      { class: "title-layout" },
      h(
        "div",
        { class: "hero" },
        freddy,
        h("h1", { class: "title-logo" }, "Midnight Prowl"),
        h("p", { class: "muted" }, "A stray cat's quest for love under the city lights"),
        h(
          "div",
          { class: "buttons", style: "width:min(320px,100%)" },
          play,
          h("button", { type: "button", onclick: () => app.showLeaderboard() }, "🏆  Leaderboard"),
          h("button", { type: "button", onclick: () => { app.uiSound(); app.startTutorial(); } }, "❓  How to Play"),
        ),
        h("p", { class: "accent pulse", "data-prompt": "start" }),
      ),
      h(
        "div",
        { class: "info-cards" },
        h("div", { class: "card" }, h("div", { class: "label" }, "Player"), h("div", {}, lb.registered ? lb.profile.name : "Not registered yet")),
        h(
          "div",
          { class: "card stat-grid" },
          stat("High score", formatNumber(app.store.data.high_score), "gold"),
          stat("Streak", `🔥 ${s.streak} day${s.streak === 1 ? "" : "s"}`),
          stat("Achievements", `${unlocked}/${ACHIEVEMENTS.length}`),
        ),
        h(
          "div",
          { class: "card" },
          h("div", { class: "label" }, "Daily challenge"),
          h("div", { style: "font-weight:700" }, `${d.icon} ${d.name}`),
          h("div", { class: "muted small" }, d.description),
          h("div", { class: "bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": dailyPct, "aria-label": "Daily challenge progress" }, h("i", { style: `width:${dailyPct}%` })),
          h("div", { class: "small" }, s.dailyDone ? h("span", { class: "success" }, "✓ Completed today") : `Reward +${Math.floor(d.reward * bonus)} points${bonus > 1 ? ` (streak ×${bonus.toFixed(1)})` : ""}`),
        ),
        h("p", { class: "footer-note" }, "Progress and scores are saved in this browser on this device."),
      ),
    ),
  );
  mount(el, play);
  refreshPrompts(app);
}

function stat(label: string, value: string, cls = ""): HTMLElement {
  return h("div", {}, h("div", { class: "label" }, label), h("div", { class: `value ${cls}` }, value));
}

// --- Registration ------------------------------------------------------------------------

export function registration(app: App): void {
  onBack = () => app.showTitle();
  const lb = app.leaderboard;
  const name = h("input", { type: "text", id: "reg-name", maxlength: 20, autocomplete: "nickname", autocapitalize: "words", enterkeyhint: "next", "aria-describedby": "reg-name-msg", value: lb.profile.name });
  // Pre-fill the email only with a real email id (spec §14.7).
  const email = h("input", { type: "email", id: "reg-email", maxlength: 254, autocomplete: "email", inputmode: "email", enterkeyhint: "go", "aria-describedby": "reg-email-msg", value: isValidEmail(lb.profile.id) ? lb.profile.id : "" });
  const nameMsg = h("div", { class: "field-msg", id: "reg-name-msg", "aria-live": "polite" });
  const emailMsg = h("div", { class: "field-msg muted", id: "reg-email-msg", "aria-live": "polite" }, "Optional. Only used as your player id on this device.");
  const submit = h("button", { class: "primary", type: "submit" }, "Let's go!");
  const form = h(
    "form",
    { class: "panel stack", style: "width:min(480px,100%)", novalidate: true, "aria-labelledby": "reg-title" },
    h("h2", { id: "reg-title", class: "center", style: "text-align:center" }, "Who's prowling tonight?"),
    h("div", {}, h("label", { for: "reg-name" }, "Your name (at least 2 characters)"), name, nameMsg),
    h("div", {}, h("label", { for: "reg-email" }, "Email (optional)"), email, emailMsg),
    h(
      "div",
      { class: "buttons" },
      submit,
      h("button", { type: "button", onclick: () => { lb.registerGuest(); toast(`Playing as ${lb.profile.name}`, "info", "🐾"); app.registered(); } }, "Skip (Play as Guest)"),
      h("button", { type: "button", onclick: () => app.showTitle() }, "Back"),
    ),
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const n = name.value.trim();
    const m = email.value.trim();
    let ok = true;
    if (n.length < 2) {
      nameMsg.textContent = "Please enter at least 2 characters.";
      nameMsg.className = "field-msg danger";
      name.setAttribute("aria-invalid", "true");
      ok = false;
    } else {
      nameMsg.textContent = "";
      name.removeAttribute("aria-invalid");
    }
    if (m !== "" && !isValidEmail(m)) {
      emailMsg.textContent = "That email doesn't look right. Fix it or leave it empty.";
      emailMsg.className = "field-msg danger";
      email.setAttribute("aria-invalid", "true");
      ok = false;
    } else email.removeAttribute("aria-invalid");
    if (!ok) {
      (n.length < 2 ? name : email).focus();
      return;
    }
    lb.register(n, m);
    toast(`Welcome, ${lb.profile.name}!`, "success", "🐾");
    app.registered();
  });
  mount(h("div", { class: "screen solid" }, form), name);
}

// --- Tutorial ------------------------------------------------------------------------------

export function tutorial(app: App): void {
  onBack = null;
  const w = app.world as TutorialWorld;
  const panel = h(
    "div",
    { class: "tutorial-panel", role: "dialog", "aria-labelledby": "tut-title", "aria-live": "polite" },
    h("h2", { id: "tut-title" }),
    h("p", { id: "tut-desc" }),
    h("p", { id: "tut-keys", class: "muted small" }),
    h("p", { id: "tut-prompt", class: "prompt" }),
    h("div", { class: "meta" }, h("span", { id: "tut-step", class: "muted small" }), h("button", { type: "button", id: "tut-skip", onclick: () => { app.uiSound(); w.skip(); } }, "Skip tutorial")),
  );
  const screen = h("div", { class: "screen", id: "tut-screen", style: "align-items:flex-start" }, panel);
  // Tap anywhere advances read-only steps, but a tap on a button never does (spec §14.4).
  screen.addEventListener("pointerdown", (e) => {
    if (isButtonTarget(e)) return;
    if (w.current.goal === "") w.advance();
  });
  mount(screen);
  updateTutorial(app, w);
}

const KEY_HINTS: Record<string, string> = {
  move: "Keys: ← → or A D. Gamepad: stick or D-pad.",
  jump_standing: "Keys: Space (or ↑ / W). Gamepad: A.",
  jump_running: "Hold ← or → for a moment, then Space. Gamepad: hold the stick, then A.",
  ledge: "Jump up through it from below. Hold ↓ / S to drop.",
  enter_window: "Climb onto the sill under the window, then jump.",
  action: "Keys: E or Shift. Gamepad: X.",
};

export function updateTutorial(app: App, w: TutorialWorld): void {
  const s = w.current;
  const set = (id: string, text: string): void => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  set("tut-title", s.title);
  set("tut-desc", s.description);
  set("tut-keys", app.input.kind === "touch" ? "" : KEY_HINTS[s.goal] ?? "");
  set("tut-step", `Step ${w.stage + 1} / ${TUTORIAL_STEPS.length}`);
  const prompt = document.getElementById("tut-prompt");
  if (prompt) {
    if (w.successText) {
      prompt.textContent = `✓ ${w.successText}`;
      prompt.classList.add("ok");
    } else {
      let action = s.action;
      if (action.startsWith("Tap") && app.input.kind !== "touch") {
        const v = app.input.kind === "keyboard" ? "Press Enter" : "Press A";
        action = v + action.replace(/^Tap anywhere|^Tap/, "");
      }
      prompt.textContent = `→ ${action}`;
      prompt.classList.remove("ok");
    }
  }
  const screen = document.getElementById("tut-screen");
  if (screen) screen.style.pointerEvents = s.goal === "" ? "auto" : "none";
  const panel = screen?.querySelector<HTMLElement>(".tutorial-panel");
  if (panel) panel.style.pointerEvents = "auto";
}

// --- Pause -------------------------------------------------------------------------------------

export function pause(app: App): void {
  onBack = () => app.resume();
  const resume = h("button", { class: "primary", type: "button", onclick: () => app.resume() }, "▶  Resume");
  const rm = h("button", { class: "toggle", type: "button", "aria-pressed": String(app.reduceMotion) }, `Reduce Motion: ${app.reduceMotion ? "ON" : "OFF"}`);
  rm.addEventListener("click", () => {
    app.setReduceMotion(!app.reduceMotion);
    rm.setAttribute("aria-pressed", String(app.reduceMotion));
    rm.textContent = `Reduce Motion: ${app.reduceMotion ? "ON" : "OFF"}`;
  });
  const el = h(
    "div",
    { class: "screen dim", role: "dialog", "aria-modal": "true", "aria-labelledby": "pause-title" },
    h(
      "div",
      { class: "panel stack", style: "width:min(420px,100%)" },
      h("h2", { id: "pause-title", style: "text-align:center" }, "Paused"),
      h(
        "div",
        { class: "buttons" },
        resume,
        confirmButton("↻  Restart", "Tap again to restart", () => app.restart()),
        confirmButton("⌂  Quit to Title", "Tap again to quit", () => app.quitToTitle()),
        rm,
      ),
      h("p", { class: "muted small", style: "text-align:center" }, "Esc, P or Start resumes."),
    ),
  );
  mount(el, resume);
}

// --- Game over -------------------------------------------------------------------------------

function motivation(info: GameOverInfo): string {
  const st = info.stats;
  if (info.firstScore) return "Your first score is on the board. Now beat it!";
  if (info.newHigh) return "A new personal best. Felicia is impressed!";
  if (st.rooms_completed === 0) return "Tip: stand on a window sill and jump into an open window.";
  if (st.love_games_won === 0) return "Tip: after a room, Felicia's pink window opens. Win her heart for an extra life.";
  if (st.best_combo < 3) return "Tip: catch mice quickly in a row to build a combo multiplier.";
  return "Every alley cat has nine lives. Go again!";
}

export function gameOver(app: App, info: GameOverInfo, returning = false): void {
  onBack = () => app.showTitle();
  gameOverReadyAt = performance.now() + (returning ? 0 : 1200);
  const st = info.stats;
  const scoreEl = h("div", { class: "big-score", "aria-live": "off" }, returning || app.reduceMotion ? formatNumber(info.score) : "0");
  const again = h("button", { class: "primary", type: "button", onclick: () => playAgain(app) }, "↻  Play Again");
  const badge = info.firstScore ? "FIRST SCORE" : info.newHigh ? "NEW HIGH SCORE!" : "";
  const players = app.leaderboard.entries.length;
  const el = h(
    "div",
    { class: "screen solid", role: "main", "aria-labelledby": "go-title" },
    h(
      "div",
      { class: "go-layout" },
      h(
        "div",
        { class: "hero" },
        h("h1", { id: "go-title" }, "Game Over"),
        h("div", { class: "sr-only" }, `Final score ${info.score}`),
        scoreEl,
        badge ? h("span", { class: "badge" }, badge) : null,
        h("p", {}, `High score ${formatNumber(info.highScore)}`, info.rank > 0 ? ` · Rank #${info.rank} of ${players}` : ""),
        h("p", { class: "muted" }, motivation(info)),
        h("p", { class: "accent", "data-prompt": "again", style: "visibility:hidden" }),
      ),
      h(
        "div",
        { class: "stack" },
        h(
          "div",
          { class: "card stat-grid" },
          stat("Mice", String(st.mice_caught)),
          stat("Rooms", String(st.rooms_completed)),
          stat("Love wins", String(st.love_games_won)),
          stat("Best combo", `${st.best_combo}×`),
          stat("Flawless", String(st.flawless_rooms)),
          stat("Time", formatTime(st.time_played)),
          stat("Difficulty", info.tierName),
          stat("Fastest room", Number.isFinite(st.fastest_room_time) ? `${st.fastest_room_time.toFixed(1)} s` : "—"),
        ),
        h(
          "div",
          { class: "buttons" },
          again,
          h("button", { type: "button", onclick: () => void share(app, info.score, info.rank) }, "📤  Share"),
          h("button", { type: "button", onclick: () => app.showLeaderboard() }, "🏆  Leaderboard"),
          h("button", { type: "button", onclick: () => app.showTitle() }, "⌂  Title"),
        ),
      ),
    ),
  );
  el.addEventListener("pointerdown", (e) => {
    if (!isButtonTarget(e)) playAgain(app);
  });
  mount(el, again);
  refreshPrompts(app);
  const prompt = el.querySelector<HTMLElement>("[data-prompt]");
  window.setTimeout(() => {
    if (prompt) prompt.style.visibility = "visible";
  }, returning ? 0 : 1200);
  if (!returning && !app.reduceMotion && info.score > 0) {
    const start = performance.now();
    const tick = (): void => {
      const t = Math.min(1, (performance.now() - start) / 600);
      scoreEl.textContent = formatNumber(info.score * (1 - (1 - t) ** 3));
      if (t < 1 && scoreEl.isConnected) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

function playAgain(app: App): void {
  if (app.mode !== "gameover" || performance.now() < gameOverReadyAt) return;
  gameOverReadyAt = Infinity; // once per press (spec §14.3)
  app.uiSound();
  app.newGame();
}

async function share(app: App, score: number, rank: number): Promise<void> {
  const text = app.leaderboard.shareText(score, rank);
  let result: ShareResult = "failed";
  try {
    if (typeof navigator.share === "function") {
      await navigator.share({ title: "Midnight Prowl", text });
      result = "share_sheet";
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      result = "clipboard";
    }
  } catch (e) {
    if ((e as DOMException)?.name === "AbortError") return; // the player closed the share sheet
    try {
      await navigator.clipboard.writeText(text);
      result = "clipboard";
    } catch {
      result = "failed";
    }
  }
  toast(SHARE_MESSAGES[result], result === "failed" ? "error" : "success", result === "failed" ? undefined : "📤");
}

// --- Leaderboard ------------------------------------------------------------------------------

export function leaderboard(app: App, back: () => void): void {
  onBack = back;
  const lb = app.leaderboard;
  const me = lb.profile.id;
  const rows = lb.top(20);
  const medals = ["🥇", "🥈", "🥉"];
  const backBtn = h("button", { class: "primary", type: "button", onclick: () => { app.uiSound(); back(); } }, "← Back");
  let body: HTMLElement;
  if (lb.loadFailed) {
    body = h("p", { class: "danger", role: "alert", style: "text-align:center" }, "⚠️ We couldn't read the saved scores.");
  } else if (rows.length === 0) {
    body = h("p", { class: "muted", style: "text-align:center" }, "No scores yet. Finish a game to set the first one!");
  } else {
    body = h(
      "div",
      { class: "table-wrap", tabindex: 0, "aria-label": "Top scores" },
      h(
        "table",
        {},
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "#"), h("th", { scope: "col" }, "Player"), h("th", { scope: "col", class: "num" }, "Score"), h("th", { scope: "col" }, "Difficulty"), h("th", { scope: "col" }, "Date"))),
        h(
          "tbody",
          {},
          ...rows.map((e, i) =>
            h(
              "tr",
              { class: e.player_id === me ? "me" : "" },
              h("td", {}, medals[i] ? `${medals[i]} ${i + 1}` : String(i + 1)),
              h("td", {}, e.name, e.player_id === me ? " (you)" : ""),
              h("td", { class: "num" }, formatNumber(e.score)),
              h("td", {}, e.difficulty),
              h("td", { class: "muted" }, e.date.slice(0, 10)),
            ),
          ),
        ),
      ),
    );
  }
  const rank = lb.rank();
  const best = lb.best();
  const el = h(
    "div",
    { class: "screen solid", role: "main", "aria-labelledby": "lb-title" },
    h(
      "div",
      { class: "panel stack lb" },
      h("h2", { id: "lb-title", style: "text-align:center" }, "🏆 Leaderboard"),
      h(
        "div",
        { class: "chips" },
        h("span", { class: "chip" }, lb.registered ? `👤 ${lb.profile.name}` : "👤 Not registered"),
        h("span", { class: "chip" }, `Best ${formatNumber(best)}`),
        h("span", { class: "chip" }, rank > 0 ? `Rank #${rank}` : "Unranked"),
        h("span", { class: "chip" }, `${lb.entries.length} player${lb.entries.length === 1 ? "" : "s"}`),
      ),
      body,
      h(
        "div",
        { class: "buttons horizontal" },
        backBtn,
        h("button", { type: "button", disabled: best <= 0, onclick: () => void share(app, best, rank) }, "📤 Share"),
        h("button", { type: "button", disabled: lb.entries.length === 0, onclick: () => exportBoard(app) }, "💾 Export"),
      ),
      h("p", { class: "footer-note" }, "Scores are stored on this device only."),
    ),
  );
  mount(el, backBtn);
}

function exportBoard(app: App): void {
  const text = app.leaderboard.exportText();
  try {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = h("a", { href: url, download: `midnight-prowl-leaderboard-${new Date().toISOString().slice(0, 10)}.txt` });
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Leaderboard downloaded as a text file", "success", "💾");
  } catch {
    toast("Couldn't download the file in this browser.", "error");
  }
}

// --- keyboard / gamepad commands on menu screens ------------------------------------------------

export function command(app: App, cmd: UiCommand): void {
  if (cmd === "back") {
    onBack?.();
    return;
  }
  if (cmd === "next" || cmd === "prev") {
    moveFocus(cmd === "next" ? 1 : -1);
    return;
  }
  // Gamepad A on a focused button presses it (keyboard Enter already does natively).
  const active = document.activeElement;
  if (active instanceof HTMLButtonElement && root().contains(active)) {
    active.click();
    return;
  }
  if (app.mode === "title") app.play();
  else if (app.mode === "gameover") playAgain(app);
}

/** Gamepad D-pad / stick moves focus through the visible controls. */
export function moveFocus(dir: 1 | -1): void {
  const items = [...root().querySelectorAll<HTMLElement>("button:not([disabled]), input")].filter((el) => el.offsetParent !== null);
  if (items.length === 0) return;
  const i = items.indexOf(document.activeElement as HTMLElement);
  const next = items[(i + dir + items.length) % items.length] ?? items[0];
  next?.focus();
}
