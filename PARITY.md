# Parity with the Godot build

✓ = same rules and numbers as the Godot source. Δ = deliberate change, with the reason.

## Why some layouts changed

The Godot rules were complete, but its levels could not be finished. Hub windows sat 570 px above
the street with a 138 px maximum jump. The Kennel, Aquarium and Love Game had no floor. The Library
plants stood on a bookcase with no collision. The Aviary bird flew out of reach. The web build
keeps the rules and redesigns the geometry. `tests/levels.test.ts` proves every goal is reachable.

## Checklist

| Feature | Status | Notes |
|---|---|---|
| Freddy physics: walk, run after 0.3 s, standing and running jumps, air control, swim, hurt, death | ✓ | Same constants. At 60 steps/s the jumps rise ~99 / ~134 px (the spec's 103 / 138 are the continuous-time values). |
| Clothesline hang/climb | Δ | It never activated in Godot (`near_hangable` was never set). Replaced by one-way ledges; hold Down to drop through. |
| 9 lives, lose a life only on death, game over at 0 | ✓ | |
| Scoring: mouse 100 + combo bonus, room 500 + 10/s left of 120 s, Love Game 1000 (×2 with gift) | ✓ | Combo bonus guards a float rounding error so ×1.2 gives +10, not +9. |
| Combo window 4 s, multiplier table, milestones | ✓ | |
| 4 difficulty tiers and the full parameter table | ✓ | `trash_cans` and `mouse_speed` were unused in Godot; now they set the hub's can count and the mouse move rate. |
| Hub: 12 windows, open timings, thrown objects, dog, cat in a can, Felicia's window | ✓ rules, Δ layout | Sills 90 px under each window, clotheslines between, fence, cans as steps. |
| Cheese Maze | ✓ rules, Δ | Freddy is held inside a hole until he moves or jumps, so Action can chain hole to hole. |
| Library | ✓ rules, Δ layout | Bookcase with 4 shelves (top at y 230); plants on the top shelf. |
| Kennel | ✓ rules, Δ layout | Real floors per row instead of a 2-row teleport jump. Bowls at x 700 + 500 b to keep them clear of the HUD. |
| Aquarium | ✓ rules, Δ | A floor and table to reach the bowl. Eels never spawn within 200 px of Freddy (an unavoidable death otherwise). |
| Aviary | ✓ rules, Δ | Cage is a solid pushable block on a table; crate step and two side shelves bring the bird band in reach. Bird base height 340 (was 250). |
| Love Game | ✓ rules, Δ layout | Rows 90 px apart (was 120) with row 0 at y 800, so Felicia sits below the HUD and a standing jump reaches the next row. One guaranteed route of solid hearts up to Felicia is kept at generation; arrows can still break it. |
| Tutorial, 11 steps, Skip, input-aware prompts | ✓ copy, Δ | "Climbing & Hanging" became "Ledges". The hazards line now says dogs hurt on the street and kill in rooms (Godot copy said "instant death", which the street dog never was). |
| Daily challenge, 7 templates, streaks, streak bonus | ✓ | Seeded by local date with FNV-1a + mulberry32, so everyone gets the same challenge per day. |
| 24 achievements | ✓ | |
| Leaderboard per device, one best per player, top 20, medals, export | ✓ | Export downloads a `.txt` file. |
| Registration (name ≥ 2, optional validated email, guest) | ✓ | |
| Save: atomic write, backup, corrupt-file recovery, typed merge | ✓ | `localStorage`; the player is told once if a save was restored or reset. |
| Juice: shake, flashes (max 3/s), vignette, freeze-frame (real time), slow-mo, particles, floating text, banners, haptics | ✓ | |
| Reduce Motion (default from `prefers-reduced-motion`) | ✓ | |
| Pause with confirm-before-restart/quit | ✓ | |
| Music | — | No music files exist in either build; the hooks are in place (ASSETS.md). |
| Installable app (PWA), online leaderboard | — | Deferred by request. |

## Not verified by automation

Game feel, difficulty balance, and real-device behaviour (iOS Safari audio unlock and safe areas,
Android Chrome vibration, gamepads) need a human playtest. In particular, Love Game cats track
Freddy's x every frame at 150 px/s, as in Godot, so a cat is often waiting on the row above.


## Playtest fixes
- Jump heights raised (stand -450 to -600, run -520 to -680, about 184 and 236 px). Releasing jump early cuts the rise (variable height). Added 0.1 s coyote time and a 0.12 s jump buffer.
- Open windows are entered on touch from any direction, with a 20 px larger entry zone (Godot required falling into them).
- Cheese Maze: Action eats a mouse in Freddy's hole, else lunges at a mouse in a neighbouring hole, else hops randomly.
- Freddy's pose follows his state (lean, stretch, landing squash, hurt shake, eat pose) and shows a speech bubble (Yum!, heart, !, Zzz).

- Review pass: fixed duplicate music loop on fast track changes (audio.ts), stale banner timers after screen changes (dom.ts), kennel drinking continuing after a hit, tutorial window rule now matches the hub, and the hub window entry zone no longer reaches the sill.
