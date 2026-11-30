# Architecture

```
src/
  sim/        Gameplay rules. Plain TypeScript, no Phaser, no DOM. Fixed 1/60 s step.
    constants.ts   All tuning numbers (marked [src] when copied from the Godot original)
    physics.ts     Boxes, solid and one-way platforms, moveBody()
    player.ts      Freddy's state machine (port of freddy.gd)
    world.ts       World / RoomWorld base classes, Drawable and Outcome types
    hub.ts, rooms/*.ts, tutorial.ts, worlds.ts
    session.ts     Score, lives, tier, combo, daily progress, achievements for one run
    combo.ts, daily.ts, achievements.ts, rng.ts, events.ts
  core/       Persistence: storage.ts (atomic writes, backup, recovery, typed merge),
              save.ts, leaderboard.ts
  app/        app.ts (state machine, sim clock, feedback), input.ts, audio.ts
  render/     scene.ts (Phaser scene that draws Drawables + effects), shapes.ts (fallback art)
  ui/         HTML screens, HUD, touch controls, toasts, tokens.css / styles.css
tests/        Vitest: physics, level reachability, room rules, storage, scoring
e2e/          Playwright: real browser at 1920×1080, 1366×768, phone landscape and portrait
```

## Data flow per frame

1. Phaser calls `PlayScene.update`, which calls `App.frame(dt)`.
2. `App.frame` polls the gamepad, then runs up to 5 fixed sim steps:
   `world.step(input.poll())`, `session.update`.
3. After each step the app drains the world's `SimEvent`s (jump, land, catch, die, …) and turns
   them into sound, haptics, screen effects and session scoring; then it drains the session's
   events (score pops, achievements, level up) into the UI.
4. When `world.outcome` is set (room complete, life lost, window entered, …) the app handles it
   once and changes screen through `go()`, which fades and queues requests made mid-transition.
5. The scene draws `world.describe()`, a flat list of rects, circles, sprites and text. A sprite
   whose image is missing or empty is drawn as a vector shape, so nothing is ever invisible.

Freeze-frames and slow motion change how much real time feeds the sim. They are measured with
`performance.now()`, so a freeze always ends.

## Why the sim is separate

Every rule can be unit-tested in Node without a browser. `tests/levels.test.ts` runs a breadth-first
search over each level using only the real jump physics and proves every goal is reachable. This
check exists because the Godot levels could not be completed (see PARITY.md).

## Persistence

`localStorage` keys: `mp.save` (progress and settings), `mp.leaderboard`, `mp.profile`, each with
`.bak` and, after damage, `.corrupt` copies. Writes go to `.tmp`, are read back and verified,
and the previous good value is kept as `.bak`. Loading merges by type, so a wrong-typed field
can't wipe a section. If storage is blocked (private mode), the game plays on in memory and says
so once.

## Test hooks

`window.__mp = { app, game }` is exposed for the Playwright tests. `app.debugEnter(kind)` jumps
straight into a world and `app.debugLoseLife()` ends the current one with a lost life.
