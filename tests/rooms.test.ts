/** Room rules and objectives, driven through World.step with scripted input. */
import { describe, expect, it } from "vitest";
import { PLAYER } from "../src/sim/constants";
import { HUB, HubWorld } from "../src/sim/hub";
import { mulberry32 } from "../src/sim/rng";
import { AQUARIUM, AquariumWorld } from "../src/sim/rooms/aquarium";
import { AVIARY, AviaryWorld } from "../src/sim/rooms/aviary";
import { CheeseWorld, holePos, neighbours } from "../src/sim/rooms/cheese";
import { KENNEL, KennelWorld } from "../src/sim/rooms/kennel";
import { LIBRARY, LibraryWorld } from "../src/sim/rooms/library";
import { LOVE, LoveWorld, heartX, rowTop } from "../src/sim/rooms/love";
import { TUTORIAL_STEPS, TutorialWorld } from "../src/sim/tutorial";
import type { World } from "../src/sim/world";
import { createWorld, randomRoom } from "../src/sim/worlds";
import { input } from "./reach";

const run = (w: World, steps: number, inp = input()): void => {
  for (let i = 0; i < steps && !w.finished; i++) w.step(inp);
};
const press = (w: World, key: "jump" | "action"): void => w.step(input({ [key]: true }));

describe("Cheese Maze", () => {
  it("Action teleports between holes and catches 4 mice to finish", () => {
    const w = new CheeseWorld(0, mulberry32(7));
    const start = holePos(12);
    w.player.teleport(start.x, start.y);
    run(w, 2);
    let guard = 0;
    while (!w.finished && guard++ < 20) {
      const here = w.freddyHole;
      expect(here).toBeGreaterThanOrEqual(0);
      const free = w.mice.filter((m) => m.hole >= 0);
      neighbours(here).forEach((n, i) => {
        const m = free[i];
        if (m) {
          m.hole = n;
          m.nextMoveAt = 999;
        }
      });
      press(w, "action");
    }
    expect(w.outcome.type).toBe("roomComplete");
    expect(w.objectivesDone).toBe(4);
  });

  it("the running dog kills Freddy on the floor", () => {
    const w = new CheeseWorld(0, mulberry32(1));
    run(w, 60 * 5);
    expect(w.player.state === "dead" || w.outcome.type === "lifeLost").toBe(true);
  });
});

describe("Library", () => {
  it("collecting all 3 plants completes the room", () => {
    const w = new LibraryWorld(0, mulberry32(1));
    const top = Math.min(...LIBRARY.SHELVES);
    for (const x of LIBRARY.PLANTS) {
      w.player.teleport(x, top - PLAYER.H / 2);
      run(w, 2);
    }
    expect(w.outcome.type).toBe("roomComplete");
  });

  it("the spider drops on Freddy and kills him", () => {
    const w = new LibraryWorld(0, mulberry32(1));
    w.player.teleport(960, LIBRARY.FLOOR - PLAYER.H / 2);
    run(w, 60 * 3);
    expect(w.player.alive).toBe(false);
  });
});

describe("Kennel", () => {
  it("drinking from every bowl completes the room", () => {
    const w = new KennelWorld(0, mulberry32(3));
    for (const b of w.bowls) {
      w.player.teleport(b.x - 30, b.y);
      run(w, 2);
      press(w, "action");
      run(w, Math.ceil(KENNEL.DRINK_TIME * 60) + 2);
      expect(b.consumed).toBe(true);
    }
    expect(w.outcome.type).toBe("roomComplete");
  });

  it("standing next to a sleeping dog wakes it and kills Freddy", () => {
    const w = new KennelWorld(0, mulberry32(3));
    const dog = w.dogs[0]!;
    w.player.teleport(dog.x, dog.y);
    run(w, 60 * 2);
    expect(dog.state).toBe("attacking");
    expect(w.player.alive).toBe(false);
  });
});

describe("Aquarium", () => {
  it("diving and eating 12 fish completes the room", () => {
    const w = new AquariumWorld(0, mulberry32(4));
    for (let i = 0; i < 60 * 6 && w.phase === "room"; i++) w.step(input({ x: 1 }));
    expect(w.phase).toBe("underwater");
    expect(w.player.state).toBe("swim");
    for (const f of w.fish) {
      w.eels = [];
      w.player.teleport(f.x, f.y);
      run(w, 1);
    }
    expect(w.outcome.type).toBe("roomComplete");
  });

  it("running out of air is a death; the surface refills it", () => {
    const w = new AquariumWorld(0, mulberry32(4));
    w.dive();
    w.fish = [];
    w.player.teleport(960, 120);
    run(w, 10);
    expect(w.air).toBe(AQUARIUM.MAX_AIR);
    w.player.teleport(960, 600);
    run(w, 60 * 32);
    expect(w.outcome.type).toBe("lifeLost");
  });

  it("each fish eaten spawns eel_per_fish eels, never on top of Freddy", () => {
    const w = new AquariumWorld(3, mulberry32(4));
    w.dive();
    const f = w.fish[0]!;
    w.player.teleport(f.x, f.y);
    run(w, 1);
    expect(w.eels.length).toBe(2);
    for (const e of w.eels) expect(Math.hypot(e.x - w.player.x, e.y - w.player.y)).toBeGreaterThan(AQUARIUM.EEL_RADIUS);
  });
});

describe("Aviary", () => {
  it("pushing the cage off the table frees the bird; catching it completes the room", () => {
    const w = new AviaryWorld(0, mulberry32(5));
    w.player.teleport(AVIARY.CAGE_START - 50, AVIARY.TABLE.top - PLAYER.H / 2);
    run(w, 2);
    for (let i = 0; i < 60 * 5 && w.phase === "push"; i++) w.step(input({ x: 1 }));
    expect(w.phase).toBe("chase");
    w.player.teleport(w.bird.x, w.bird.y);
    run(w, 1);
    expect(w.outcome.type).toBe("roomComplete");
  });
});

describe("Love Game", () => {
  const top = (w: LoveWorld): void => w.player.teleport(LOVE.FELICIA_X, rowTop(LOVE.ROWS - 1) - PLAYER.H / 2);

  it("reaching Felicia with the gift still held wins doubled", () => {
    const w = new LoveWorld(0, mulberry32(1));
    w.cats = [];
    top(w);
    run(w, 3);
    expect(w.outcome).toEqual({ type: "loveWon", doubled: true });
  });

  it("dropping the gift without delivering it wins single", () => {
    const w = new LoveWorld(0, mulberry32(1));
    w.cats = [];
    press(w, "action");
    expect(w.giftHeld).toBe(false);
    top(w);
    run(w, 3);
    expect(w.outcome).toEqual({ type: "loveWon", doubled: false });
  });

  it("a cat that reaches the dropped gift is stunned and the gift counts as delivered", () => {
    const w = new LoveWorld(0, mulberry32(1));
    w.cats = [{ row: 1, x: 1500, stunnedUntil: 0 }];
    w.player.teleport(heartX(4), rowTop(1) - PLAYER.H / 2);
    w.hearts.filter((h) => h.row === 1).forEach((h) => (h.platform.active = true));
    run(w, 2);
    w.cats[0]!.x = 1500;
    press(w, "action");
    w.player.teleport(heartX(0), rowTop(0) - PLAYER.H / 2); // get out of the cat's way
    run(w, 60 * 8);
    expect(w.delivered).toBe(true);
  });

  it("being knocked down on the bottom row fails (no life lost)", () => {
    const w = new LoveWorld(0, mulberry32(1));
    run(w, 2);
    w.knockDown();
    expect(w.outcome.type).toBe("loveFailed");
  });

  it("a knock-down on a higher row drops Freddy one row", () => {
    const w = new LoveWorld(0, mulberry32(1));
    w.cats = [];
    for (const h of w.hearts) h.platform.active = true;
    w.player.teleport(heartX(2), rowTop(3) - PLAYER.H / 2);
    run(w, 3);
    expect(w.row).toBe(3);
    w.knockDown();
    run(w, 30);
    expect(w.row).toBe(2);
    expect(w.finished).toBe(false);
  });

  it("break chance grows with tier and row 0 is always a solid floor", () => {
    const broken = (tier: 0 | 3): number => {
      let n = 0;
      for (let s = 0; s < 40; s++) n += new LoveWorld(tier, mulberry32(s)).hearts.filter((h) => h.platform.active === false).length;
      return n;
    };
    expect(broken(3)).toBeGreaterThan(broken(0));
    const w = new LoveWorld(3, mulberry32(9));
    expect(w.platforms.find((p) => p.tag === "floor")?.oneWay).toBe(false);
  });

  it("Felicia and the top row sit below the HUD band", () => {
    const w = new LoveWorld(0, mulberry32(1));
    expect(w.feliciaY - 32).toBeGreaterThan(150);
  });
});

describe("Hub", () => {
  it("falling into an open window enters it; Felicia's window starts the Love Game", () => {
    const w = new HubWorld(0, mulberry32(2), true);
    w.dog = null;
    const fel = w.windows.find((x) => x.felicia)!;
    w.player.teleport(fel.x, fel.y - 20);
    w.player.body.vy = 50;
    w.player.enter("fall");
    w.step(input());
    expect(w.outcome).toEqual({ type: "enterWindow", felicia: true });
  });

  it("a closed window bounces Freddy instead", () => {
    const w = new HubWorld(0, mulberry32(2), false);
    for (const win of w.windows) win.open = false;
    const win = w.windows[5]!;
    win.closeAt = 999;
    w.windows[0]!.open = true;
    w.windows[0]!.closeAt = 999;
    w.player.teleport(win.x, win.y - 20);
    w.player.body.vy = 50;
    w.player.enter("fall");
    w.step(input());
    expect(w.finished).toBe(false);
    expect(w.player.body.vy).toBeLessThan(0);
  });

  it("at least one window is always open, and the street dog only hurts", () => {
    const w = new HubWorld(3, mulberry32(8), false);
    for (let i = 0; i < 60 * 30; i++) {
      w.step(input());
      expect(w.windows.some((x) => x.open)).toBe(true);
    }
    expect(w.player.alive).toBe(true);
    expect(w.outcome.type).toBe("none");
  });

  it("trash cans follow the difficulty table", () => {
    expect(new HubWorld(0, mulberry32(1), false).cans.length).toBe(6);
    expect(new HubWorld(3, mulberry32(1), false).cans.length).toBe(3);
    expect(HUB.ROWS.length * HUB.COLUMNS.length).toBe(12);
  });
});

describe("Tutorial", () => {
  it("has the 11 original steps", () => {
    expect(TUTORIAL_STEPS.length).toBe(11);
    expect(TUTORIAL_STEPS[0]!.title).toBe("Welcome to Midnight Prowl!");
    expect(TUTORIAL_STEPS[10]!.title).toBe("You're Ready!");
  });

  it("read-only steps advance on demand; practice steps advance on their goal", () => {
    const w = new TutorialWorld(0, mulberry32(1));
    w.advance();
    expect(w.stage).toBe(1);
    w.advance(); // ignored: practice step
    expect(w.stage).toBe(1);
    for (let i = 0; i < 90; i++) w.step(input({ x: 1 }));
    run(w, 60);
    expect(w.stage).toBe(2); // moved 200 px
    press(w, "jump");
    run(w, 60);
    expect(w.stage).toBe(3);
  });

  it("Skip finishes it", () => {
    const w = new TutorialWorld(0, mulberry32(1));
    w.skip();
    expect(w.outcome.type).toBe("tutorialDone");
  });
});

describe("World factory", () => {
  it("creates every kind and picks rooms uniformly", () => {
    for (const k of ["hub", "love", "tutorial", "cheese", "library", "kennel", "aquarium", "aviary"] as const) {
      const w = createWorld(k, 0, mulberry32(1));
      expect(w.describe().length).toBeGreaterThan(2);
    }
    const counts = new Map<string, number>();
    const rng = mulberry32(42);
    for (let i = 0; i < 5000; i++) {
      const r = randomRoom(rng);
      counts.set(r, (counts.get(r) ?? 0) + 1);
    }
    for (const c of counts.values()) expect(c).toBeGreaterThan(850);
  });
});
