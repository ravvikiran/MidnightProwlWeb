# Midnight Prowl (web edition)

Freddy the stray cat's quest for love, rebuilt for the browser from the Godot original. It runs
in current Chrome, Edge, Firefox and Safari on phones, tablets and desktops. Landscape.

Stack: TypeScript (strict), Phaser 3, Vite. Menus and HUD are HTML/CSS. No backend: progress and
the leaderboard live in this browser's `localStorage`.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173, also on your LAN (see below)
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload, reachable from other devices on your network |
| `npm run build` | Type-check, then build a static site into `dist/` |
| `npm run preview` | Serve the built `dist/` |
| `npm test` | Unit and level-reachability tests (Vitest, Node) |
| `npm run e2e` | Browser tests at 4 screen sizes (Playwright; run `npm run build` first, and `npx playwright install chromium` once) |
| `npm run typecheck` | TypeScript only |

### Play on your phone during development

1. Put the phone and the computer on the same Wi-Fi.
2. Run `npm run dev`. Vite prints a `Network:` URL such as `http://192.168.1.20:5173`.
3. Open that URL on the phone and turn it sideways. Allow the port through the firewall if asked.

## Deploy

`npm run build` produces a fully static `dist/` folder with relative paths, so it works from any
static host or sub-folder: GitHub Pages, Netlify, Cloudflare Pages, itch.io (upload `dist/` as a
zip, "HTML" project), or any web server. No server code or environment variables are needed.
Serve over HTTPS so sharing, clipboard and vibration work on phones.

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Move | ← → or A D | Left stick / D-pad | Joystick (left side, follows your thumb) |
| Jump | Space, ↑ or W | A | JUMP |
| Action (some rooms) | E or Shift | X | ACTION |
| Drop through a ledge | Hold ↓ or S | Hold down | Hold the joystick down |
| Swim | Arrows / WASD | Stick | Joystick |
| Pause | Esc or P | Start | ⏸ button |
| Confirm on menus | Enter | A | Tap |

On-screen controls appear only when you play by touch.

## How the game works

Climb the alley's window sills and clotheslines, then drop into an open (blue) window to play one
of five rooms: Cheese Maze, Library, Kennel, Aquarium, Aviary. Finishing a room opens Felicia's
pink window and the Love Game, where you climb rows of hearts to her for an extra life and a
harder difficulty tier. You start with 9 lives. Daily challenges, streaks, 24 achievements and a
per-device leaderboard carry over between sessions.

## More documentation

- [ARCHITECTURE.md](ARCHITECTURE.md): how the code is organised
- [PARITY.md](PARITY.md): feature-by-feature comparison with the Godot build, and every deliberate change
- [ASSETS.md](ASSETS.md): art and sound, and how to add music
- [CONTRIBUTING.md](CONTRIBUTING.md): conventions and the test workflow

The full design specification is `AlleyCatGame/web-port/WEB_PORT_SPEC.md` in the Godot repo.
