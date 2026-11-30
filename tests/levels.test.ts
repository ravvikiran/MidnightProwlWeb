/** Every goal in every level can be reached with the real jump physics (spec §0, §4, §6). */
import { describe, expect, it } from "vitest";
import { PLAYER } from "../src/sim/constants";
import { HUB, HubWorld } from "../src/sim/hub";
import type { Platform } from "../src/sim/physics";
import { mulberry32 } from "../src/sim/rng";
import { AVIARY, AviaryWorld } from "../src/sim/rooms/aviary";
import { KennelWorld } from "../src/sim/rooms/kennel";
import { LIBRARY, LibraryWorld } from "../src/sim/rooms/library";
import { LOVE, LoveWorld } from "../src/sim/rooms/love";
import { TUTORIAL, TutorialWorld } from "../src/sim/tutorial";
import { maneuvers, reachable, samples, simulate } from "./reach";

const byTag = (ps: Platform[], tag: string): Platform[] => ps.filter((p) => p.tag === tag);
const first = (ps: Platform[], tag: string): Platform => byTag(ps, tag)[0] as Platform;

describe("Hub", () => {
  for (const tier of [0, 3] as const) {
    it(`every sill is reachable from the street (tier ${tier})`, () => {
      const w = new HubWorld(tier, mulberry32(1), false);
      const seen = reachable(w.platforms, first(w.platforms, "street"));
      for (const sill of byTag(w.platforms, "sill")) expect(seen.has(sill), `sill at ${sill.x},${sill.y}`).toBe(true);
    });
  }

  it("every window can be entered from its sill (falling into it)", () => {
    const w = new HubWorld(0, mulberry32(1), false);
    const sills = byTag(w.platforms, "sill");
    w.windows.forEach((win, i) => {
      const sill = sills[i] as Platform;
      const probe = { x: win.x - HUB.WIN_W / 2, y: win.y - HUB.WIN_H / 2, w: HUB.WIN_W, h: HUB.WIN_H };
      const ok = samples(sill).some((x) => maneuvers().some((m) => simulate(w.platforms, sill, x, m, [probe]).touchedFalling.has(0)));
      expect(ok, `window ${i}`).toBe(true);
    });
  });
});

describe("Library", () => {
  it("the top shelf (plants) is reachable from the floor", () => {
    const w = new LibraryWorld(0, mulberry32(1));
    const seen = reachable(w.platforms, first(w.platforms, "floor"));
    const top = byTag(w.platforms, "shelf").find((s) => s.y === Math.min(...LIBRARY.SHELVES)) as Platform;
    expect(seen.has(top)).toBe(true);
    // Standing on the top shelf touches every plant's pickup box.
    for (const pl of w.plants) expect(pl.y - 20 < top.y && pl.y > top.y - PLAYER.H).toBe(true);
  });
});

describe("Kennel", () => {
  it("every row is reachable from the bottom", () => {
    const w = new KennelWorld(0, mulberry32(1));
    const seen = reachable(w.platforms, first(w.platforms, "row0"));
    for (const p of w.platforms) expect(seen.has(p), p.tag).toBe(true);
  });
});

describe("Aviary", () => {
  it("table and both bird shelves are reachable from the floor", () => {
    const w = new AviaryWorld(0, mulberry32(1));
    const seen = reachable(w.platforms, first(w.platforms, "floor"));
    expect(seen.has(first(w.platforms, "table"))).toBe(true);
    for (const s of byTag(w.platforms, "shelf")) expect(seen.has(s), `shelf ${s.x}`).toBe(true);
  });

  it("from a shelf Freddy can reach the whole bird band", () => {
    const w = new AviaryWorld(0, mulberry32(1));
    const shelf = byTag(w.platforms, "shelf")[0] as Platform;
    const standY = AVIARY.SHELF_TOP - PLAYER.H / 2;
    const lowBird = AVIARY.BIRD_BASE_Y + AVIARY.BIRD_AMPLITUDE;
    const highBird = AVIARY.BIRD_BASE_Y - AVIARY.BIRD_AMPLITUDE;
    expect(Math.abs(standY - lowBird)).toBeLessThanOrEqual(AVIARY.CATCH_RADIUS);
    const r = simulate(w.platforms, shelf, shelf.x + shelf.w / 2, maneuvers()[0]!);
    expect(r.minCenterY).toBeLessThan(highBird + AVIARY.CATCH_RADIUS);
  });
});

describe("Love Game", () => {
  it("the top row is reachable with every heart intact", () => {
    const w = new LoveWorld(0, mulberry32(1));
    for (const h of w.hearts) h.platform.active = true;
    const seen = reachable(w.platforms, first(w.platforms, "floor"));
    const top = w.hearts.filter((h) => h.row === LOVE.ROWS - 1).map((h) => h.platform);
    expect(top.some((p) => seen.has(p))).toBe(true);
  });

  for (const seed of [1, 2, 3, 4, 5]) {
    it(`the generated layout always has a route to Felicia (tier 3, seed ${seed})`, () => {
      const w = new LoveWorld(3, mulberry32(seed));
      const active = w.platforms.filter((p) => p.active !== false);
      const seen = reachable(active, first(w.platforms, "floor"));
      const goal = w.hearts.find((h) => h.row === LOVE.ROWS - 1 && Math.abs(h.platform.x + h.platform.w / 2 - LOVE.FELICIA_X) <= 40);
      expect(goal).toBeDefined();
      expect(goal!.platform.active).not.toBe(false);
      expect(seen.has(goal!.platform)).toBe(true);
    });
  }
});

describe("Tutorial yard", () => {
  it("the ledge and the practice window are reachable", () => {
    const w = new TutorialWorld(0, mulberry32(1));
    const floor = first(w.platforms, "floor");
    const seen = reachable(w.platforms, floor);
    expect(seen.has(first(w.platforms, "sill"))).toBe(true);
    const W = TUTORIAL.WINDOW;
    const sill = first(w.platforms, "sill");
    const probe = { x: W.x - W.w / 2, y: W.y - W.h / 2, w: W.w, h: W.h };
    expect(samples(sill).some((x) => simulate(w.platforms, sill, x, maneuvers()[0]!, [probe]).touchedFalling.has(0))).toBe(true);
  });
});
