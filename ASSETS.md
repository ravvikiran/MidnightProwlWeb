# Assets

Everything in `public/assets/` was copied from the Godot repo's `assets/` folder with the same
names (`.import`, `.tres` and `.gdkeep` files skipped). Vite serves `public/` as-is.

| Used | Files |
|---|---|
| Freddy, Felicia (8 fps idle) | `sprites/freddy/idle_0..9.png`, `sprites/felicia/idle_0..9.png` |
| Mice, spider, fish, bird | `sprites/entities/*.png` |
| Bowls, plants, sleeping dogs, crate | `sprites/entities/food_bowl.png`, `sprites/environments/{potted_plant,sleeping_cat,crate}.png` |
| Sound effects | `audio/sfx/*.ogg` (14 files) |

Drawn in code (no file exists, or the file isn't usable): dogs, broom, eels, enemy cats, cupids,
trash cans, windows, platforms and the Love Game hearts. `sprites/ui/heart_full.png` is an orange
tile, not a heart, so it isn't used. Every sprite also has a drawn fallback (`src/render/shapes.ts`).

## Adding art

Drop a PNG into `public/assets/sprites/...` and register its key in `IMAGES` in
`src/render/scene.ts`. A world references it by key in `describe()`. Images render with
nearest-neighbour filtering (pixel art).

## Adding music

The Godot repo has no music. The game asks for `public/assets/audio/music/<key>.ogg` with keys
`title`, `alleyway`, `minigame`, `love_game` and `game_over`, and plays silence for any that are
missing. Add files with those names and they crossfade in automatically (1 s, looped).

Safari before version 17 can't play OGG. If older iPhones matter, convert the sounds to `.m4a`
and extend `Audio.load` in `src/app/audio.ts` to try that extension.
