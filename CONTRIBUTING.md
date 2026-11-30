# Contributing

## Workflow

```bash
npm install
npm run dev            # play while you work
npm test               # fast: rules, physics, level reachability, storage
npm run build && npm run e2e   # slower: real browser at 4 sizes, screenshots in e2e/screenshots/
```

Run `npx playwright install chromium` once before the first `npm run e2e`.

## Rules of the road

- Gameplay code goes in `src/sim/` and must not import Phaser or touch the DOM. Use the world's
  `rng`, never `Math.random()`, so tests are deterministic.
- Tuning numbers live in `src/sim/constants.ts` or a room's constant block. Values marked `[src]`
  come from the Godot original; change them only after a playtest. Mark web-only changes `[web]`
  with the reason, and add them to PARITY.md.
- If you move a platform or goal, `tests/levels.test.ts` must still pass. It proves every goal is
  reachable with the real jump: a standing jump rises about 99 px and a running jump about 134 px
  at 60 steps per second.
- UI uses the tokens in `src/ui/tokens.css`. Keep text at 4.5:1 contrast or better, touch targets at
  48 × 48 px or larger, and a visible focus ring. Never signal state with colour alone.
- Anything that moves or flashes must respect reduced motion (`app.reduceMotion`, the
  `.reduce-motion` class). Never allow more than 3 full-screen flashes per second.
- Storage calls go through `src/core/storage.ts` and must never throw.

## Style

TypeScript strict mode with `noUncheckedIndexedAccess`. Small modules, no framework for the UI.
Comments explain why, not what.
