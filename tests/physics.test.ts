import { describe, expect, it } from "vitest";
import { PLAYER, STEP } from "../src/sim/constants";
import { EventSink } from "../src/sim/events";
import { ledge, rect } from "../src/sim/physics";
import { Player } from "../src/sim/player";
import { input, standOn } from "./reach";

const floor = rect(-1000, 1000, 4000, 200);

function apexRise(running: boolean): number {
  const p = standOn([floor], floor, 0);
  const startY = p.y;
  let minY = p.y;
  for (let i = 0; i < 200; i++) {
    const inp = running ? input({ x: 1, jump: i === 25 }) : input({ jump: i === 0 });
    p.step(STEP, inp, [floor]);
    minY = Math.min(minY, p.y);
  }
  return startY - minY;
}

describe("Freddy physics", () => {
  it("standing jump rises about 179 px ([web] retuned from Godot's ~100 px)", () => {
    const h = apexRise(false);
    expect(h).toBeGreaterThan(170);
    expect(h).toBeLessThan(190);
  });

  it("running jump rises about 230 px ([web] retuned from Godot's ~134 px)", () => {
    const h = apexRise(true);
    expect(h).toBeGreaterThan(220);
    expect(h).toBeLessThan(240);
  });

  it("releasing jump early gives a shorter hop than holding it", () => {
    const run = (held: boolean): number => {
      const p = standOn([floor], floor, 0);
      const y0 = p.y;
      let minY = p.y;
      for (let i = 0; i < 100; i++) {
        p.step(STEP, input({ jump: i === 0, jumpHeld: i < 3 || held }), [floor]);
        minY = Math.min(minY, p.y);
      }
      return y0 - minY;
    };
    const tap = run(false);
    expect(tap).toBeGreaterThan(30);
    expect(tap).toBeLessThan(run(true) * 0.5);
  });
  it("can still jump shortly after walking off a ledge (coyote time)", () => {
    const l = rect(-100, 1000, 100, 200);
    const p = standOn([l], l, -60);
    let jumped = false;
    for (let i = 0; i < 40 && !jumped; i++) {
      p.step(STEP, input({ x: 1, jump: i === 8 }), [l]);
      jumped = p.state === "jump";
    }
    expect(jumped).toBe(true);
  });  it("becomes RUN after 0.3 s of continuous movement", () => {
    const p = standOn([floor], floor, 0);
    for (let i = 0; i < 17; i++) p.step(STEP, input({ x: 1 }), [floor]);
    expect(p.state).toBe("walk");
    for (let i = 0; i < 3; i++) p.step(STEP, input({ x: 1 }), [floor]);
    expect(p.state).toBe("run");
    expect(p.body.vx).toBe(PLAYER.RUN);
  });

  it("running jump uses vx = 490", () => {
    const p = standOn([floor], floor, 0);
    for (let i = 0; i < 25; i++) p.step(STEP, input({ x: 1 }), [floor]);
    p.step(STEP, input({ x: 1, jump: true }), [floor]);
    expect(p.body.vx).toBeCloseTo(PLAYER.RUN * PLAYER.RUN_JUMP_H_BOOST, 5);
    expect(p.lastJumpWasRunning).toBe(true);
  });

  it("passes up through a one-way ledge and lands on it", () => {
    const l = ledge(0, 920, 200);
    const plats = [floor, l];
    const p = standOn(plats, floor, 0);
    for (let i = 0; i < 120; i++) p.step(STEP, input({ jump: i === 0 }), plats);
    expect(p.body.onFloor).toBe(true);
    expect(p.body.floor).toBe(l);
  });

  it("holding Down for 0.15 s drops through a one-way ledge", () => {
    const l = ledge(0, 920, 200);
    const plats = [floor, l];
    const p = standOn(plats, l, 0);
    for (let i = 0; i < 6; i++) p.step(STEP, input({ down: true }), plats);
    expect(p.body.floor).toBe(l); // 0.1 s: still standing
    for (let i = 0; i < 90; i++) p.step(STEP, input({ down: i < 10 }), plats);
    expect(p.body.floor).toBe(floor);
  });

  it("solid blocks stop sideways movement", () => {
    const wall = rect(100, 800, 50, 200);
    const plats = [floor, wall];
    const p = standOn(plats, floor, 0);
    for (let i = 0; i < 120; i++) p.step(STEP, input({ x: 1 }), plats);
    expect(p.x).toBeLessThanOrEqual(100 - PLAYER.W / 2 + 0.001);
  });

  it("hurt knocks back, then grants 1.5 s of blinking invulnerability", () => {
    const p = new Player(0, 970, new EventSink());
    p.step(STEP, input(), [floor]);
    expect(p.takeDamage()).toBe(true);
    expect(p.state).toBe("hurt");
    for (let i = 0; i < 31; i++) p.step(STEP, input(), [floor]);
    expect(p.invulnerable).toBe(true);
    expect(p.takeDamage()).toBe(false);
    for (let i = 0; i < 95; i++) p.step(STEP, input(), [floor]);
    expect(p.invulnerable).toBe(false);
  });

  it("death finishes after 1 s", () => {
    const p = new Player(0, 970, new EventSink());
    p.die("test");
    for (let i = 0; i < 59; i++) p.step(STEP, input(), [floor]);
    expect(p.deathFinished).toBe(false);
    for (let i = 0; i < 3; i++) p.step(STEP, input(), [floor]);
    expect(p.deathFinished).toBe(true);
  });
});
