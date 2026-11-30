---
inclusion: always
---

# Midnight Prowl (web edition): project context

Browser rebuild of the Godot 4.6 Android game Midnight Prowl. TypeScript (strict) + Phaser 3.90 +
Vite 8, Vitest, Playwright. HTML/CSS menus and HUD. No backend. Landscape only.

Read these before changing things: `README.md` (run, build, deploy, controls), `ARCHITECTURE.md`
(code layout and data flow), `PARITY.md` (every change from the Godot build), `CONTRIBUTING.md`.

## Related folders

- Godot original: `c:\Users\rvajjhala\Downloads\Personal Docs\AlleyCatGame` (sibling folder).
- Design spec: `AlleyCatGame/web-port/WEB_PORT_SPEC.md`. Values marked [src] are copied from the
  Godot source; [web] marks deliberate changes. Asset notes: `AlleyCatGame/web-port/ASSETS_TO_COPY.md`.
- Art and sound were copied from `AlleyCatGame/assets/` into `public/assets/`.

## User preferences

- Do not commit in either repo unless the user asks. The user commits themselves.
  - `MidnightProwlWeb`: `git init` done, nothing committed.
  - `AlleyCatGame`: last user commit `e34687e` (Phases 1–5). Phase 6–8 changes and the
    `web-port/` docs are still uncommitted.
- The game is landscape, not portrait.
- Leaderboard stays per-device (localStorage). Online leaderboard and PWA/installable are deferred
  ("will see later").
- The user likes work carried through to the end and one clear report when done.

## Status

Done and passing: `npm run build`, `npm test` (73 unit tests, including a level-reachability search
in `tests/levels.test.ts`), `npm run e2e` (23 pass, 5 intentionally skipped, at 1920×1080,
1366×768, phone landscape, phone portrait). Screenshots go to `e2e/screenshots/` (gitignored).

Open items:
- Human playtest: feel and difficulty; real iOS Safari (audio unlock, safe areas); Android
  vibration; gamepads.
- Love Game cats track Freddy's x every frame at 150 px/s (faithful to Godot `love_game.gd`), so a
  cat usually waits on the row above. Likely needs tuning after a playtest.
- No music files exist anywhere. Hooks expect `public/assets/audio/music/{title,alleyway,minigame,love_game,game_over}.ogg`.
- OGG doesn't play on Safari before 17; `.m4a` fallback not added.
- `sprites/ui/heart_full.png` is an orange tile, not a heart, so Love Game hearts are drawn in code.

## Key facts and gotchas

- Gameplay lives in `src/sim/` with no Phaser or DOM imports, fixed 1/60 s step, world `rng` only
  (never `Math.random()`). Rendering only draws `world.describe()`.
- Discrete jump heights at 60 Hz: standing ≈ 99.6 px, running ≈ 133.6 px. Any layout change must
  keep `tests/levels.test.ts` passing.
- Outcomes set outside a step (Skip, test hooks) are handled once per world in `App.frame`
  (`handledWorld`). Screen changes go through `App.go()`, which queues during fades.
- Test hooks: `window.__mp.app.debugEnter(kind)`, `debugLoseLife()`.
- Clicking (mouse) switches input kind to keyboard and hides touch controls; e2e uses `tap()` on
  touch projects. Headless WebGL is slow: Playwright runs with 3 workers; wait on sim state, not time.

## Shell (Windows PowerShell 5)

- Output is often empty or truncated. For long jobs (e2e, installs) write a .ps1, launch with
  `Start-Process powershell -File ... -WindowStyle Hidden`, log to `%TEMP%`, and poll a done file.
- `Set-Content -Encoding utf8` writes a BOM that breaks npm. Use
  `[IO.File]::WriteAllText(path, text, (New-Object System.Text.UTF8Encoding($false)))` or the
  file-write tool.
- Redirect `npx tsc` / `npx vitest` output to a file and read it back to see results reliably.

## Godot side warning

Don't run Godot probes against the real project: one once overwrote the real save in
`%APPDATA%\Godot\app_userdata\Midnight Prowl` (restored from `.bak`). Use a sandbox copy
(`%TEMP%\mp_sandbox` with `config/name` renamed). Godot console binary:
`C:\Users\rvajjhala\Downloads\Godot_v4.6.3-stable_win64\Godot_v4.6.3-stable_win64_console.exe`.
