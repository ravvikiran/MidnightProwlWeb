import { describe, expect, it } from "vitest";
import { holePos, CheeseWorld } from "../src/sim/rooms/cheese";
import { mulberry32 } from "../src/sim/rng";
import { HUB, HubWorld } from "../src/sim/hub";
import { input } from "./reach";

describe("Cheese Maze pounce", () => {
  it("pressing action next to a mouse in your hole eats it", () => {
    const w = new CheeseWorld(0, mulberry32(3));
    const m = w.mice[0]!;
    m.hole = 12; // bottom row, reachable
    m.nextMoveAt = 999;
    for (const o of w.mice) if (o !== m) o.nextMoveAt = 999;
    const h = holePos(12);
    w.player.teleport(h.x, h.y);
    w.step(input({ action: true }));
    expect(m.hole).toBe(-1);
    expect(w.objectivesDone).toBe(1);
    expect(w.player.emote.kind).toBe("eat");
  });
});

describe("Hub windows", () => {
  it("touching an open window while rising enters it", () => {
    const w = new HubWorld(0, mulberry32(1), false);
    const win = w.windows[0]!;
    win.open = true;
    win.closeAt = 999;
    w.player.teleport(win.x, win.y + HUB.WIN_H / 2 + 20);
    w.player.body.vy = -300;
    w.step(input());
    expect(w.outcome.type).toBe("enterWindow");
  });
});
describe("Hub sills", () => {
  it("standing on a sill under an open window does not enter it", () => {
    const w = new HubWorld(0, mulberry32(1), false);
    const win = w.windows[0]!;
    win.open = true;
    win.closeAt = 999;
    w.player.teleport(win.x, win.y + HUB.SILL_OFFSET - 30 - 0.01);
    for (let i = 0; i < 30; i++) w.step(input());
    expect(w.outcome.type).toBe("none");
  });
});