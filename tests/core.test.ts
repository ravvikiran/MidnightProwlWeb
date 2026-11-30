import { describe, expect, it } from "vitest";
import { Leaderboard, LEADERBOARD_KEY, PROFILE_KEY, isValidEmail } from "../src/core/leaderboard";
import { SAVE_KEY, SaveStore, defaultSave } from "../src/core/save";
import { MemoryKV, mergeTyped, readRecovering, writeAtomic } from "../src/core/storage";
import { ACHIEVEMENTS } from "../src/sim/achievements";
import { Combo } from "../src/sim/combo";
import { CHALLENGE_TEMPLATES, challengeFor, nextStreak, streakBonus, yesterdayOf } from "../src/sim/daily";
import { fnv1a, mulberry32 } from "../src/sim/rng";
import { Session } from "../src/sim/session";

describe("storage", () => {
  it("writes atomically and keeps the previous good value as .bak", () => {
    const kv = new MemoryKV();
    expect(writeAtomic(kv, "k", '{"a":1}')).toBe(true);
    expect(writeAtomic(kv, "k", '{"a":2}')).toBe(true);
    expect(kv.getItem("k")).toBe('{"a":2}');
    expect(kv.getItem("k.bak")).toBe('{"a":1}');
    expect(kv.getItem("k.tmp")).toBeNull();
  });

  it("a full quota returns false and never throws", () => {
    const kv = new MemoryKV();
    writeAtomic(kv, "k", '{"a":1}');
    kv.failWrites = true;
    expect(writeAtomic(kv, "k", '{"a":2}')).toBe(false);
    expect(kv.getItem("k")).toBe('{"a":1}');
  });

  it("a corrupt value is kept as .corrupt and the backup restored", () => {
    const kv = new MemoryKV();
    kv.setItem("k", "{oops");
    kv.setItem("k.bak", '{"a":1}');
    const r = readRecovering(kv, "k");
    expect(r.data).toEqual({ a: 1 });
    expect(r.notice).toBe("restored_backup");
    expect(kv.getItem("k.corrupt")).toBe("{oops");
  });

  it("corrupt with no backup reports a reset; missing reports nothing", () => {
    const kv = new MemoryKV();
    kv.setItem("k", "[]");
    expect(readRecovering(kv, "k")).toEqual({ data: null, notice: "reset" });
    expect(readRecovering(new MemoryKV(), "k")).toEqual({ data: null, notice: "none" });
  });

  it("a vanished main key falls back to the backup", () => {
    const kv = new MemoryKV();
    kv.setItem("k.bak", '{"a":3}');
    expect(readRecovering(kv, "k")).toEqual({ data: { a: 3 }, notice: "restored_backup" });
  });

  it("merges by type", () => {
    const d = { n: 1, s: "x", b: true, o: { a: 1, b: 2 }, open: {} as Record<string, number>, stats: { x: 0 } as Record<string, number> };
    const m = mergeTyped(d, { n: "nope", s: "y", b: 0, o: { a: 5, b: "bad" }, open: { k: 1, bad: {} }, stats: { x: 2.5, extra: 3, junk: "a" }, unknown: 1 });
    expect(m).toEqual({ n: 1, s: "y", b: true, o: { a: 5, b: 2 }, open: { k: 1 }, stats: { x: 2.5, extra: 3 } });
    expect(mergeTyped(d, { o: 5 }).o).toEqual({ a: 1, b: 2 });
  });
});

describe("SaveStore", () => {
  it("loads defaults, saves, and reloads", () => {
    const kv = new MemoryKV();
    const s = new SaveStore(kv);
    expect(s.data).toEqual(defaultSave());
    s.data.high_score = 1234;
    s.data.stats_all_time["deaths_by_dog"] = 2;
    expect(s.save()).toBe(true);
    const again = new SaveStore(kv);
    expect(again.data.high_score).toBe(1234);
    expect(again.data.stats_all_time["deaths_by_dog"]).toBe(2);
  });

  it("tells the player once when a save was restored", () => {
    const kv = new MemoryKV();
    const s = new SaveStore(kv);
    s.data.high_score = 10;
    s.save();
    s.data.high_score = 20;
    s.save();
    kv.setItem(SAVE_KEY, "garbage");
    const r = new SaveStore(kv);
    expect(r.data.high_score).toBe(10);
    expect(r.consumeNotice()).toBe("restored_backup");
    expect(r.consumeNotice()).toBe("none");
  });

  it("a hand-edited wrong-typed field can't wipe settings", () => {
    const kv = new MemoryKV();
    kv.setItem(SAVE_KEY, JSON.stringify({ high_score: 50, settings: 5 }));
    const s = new SaveStore(kv);
    expect(s.data.high_score).toBe(50);
    expect(s.settings.sfx_volume).toBe(1);
  });
});

describe("Leaderboard", () => {
  it("keeps one best entry per player and ranks by score", () => {
    const kv = new MemoryKV();
    const lb = new Leaderboard(kv);
    expect(lb.submit(100, "Kitten")).toBe(-1); // not registered
    lb.register("Ann");
    lb.submit(300, "Kitten");
    lb.submit(200, "Kitten");
    expect(lb.best()).toBe(300);
    lb.register("Bob", "Bob@Example.com");
    expect(lb.profile.id).toBe("bob@example.com");
    expect(lb.submit(500, "Tomcat")).toBe(1);
    const again = new Leaderboard(kv);
    expect(again.top().map((e) => e.name)).toEqual(["Bob", "Ann"]);
    expect(again.rank("ann")).toBe(2);
    expect(again.exportText()).toContain("Total Players: 2");
  });

  it("drops corrupt rows and flags an unreadable board", () => {
    const kv = new MemoryKV();
    kv.setItem(LEADERBOARD_KEY, JSON.stringify({ entries: [{ name: "ok", score: 5, player_id: "ok" }, { name: "bad", score: "x" }, null] }));
    expect(new Leaderboard(kv).entries.length).toBe(1);
    const kv2 = new MemoryKV();
    kv2.setItem(LEADERBOARD_KEY, "{{{");
    const lb = new Leaderboard(kv2);
    expect(lb.loadFailed).toBe(true);
    expect(lb.entries.length).toBe(0);
  });

  it("guest names and profile persist", () => {
    const kv = new MemoryKV();
    new Leaderboard(kv).registerGuest(() => 0.1234);
    expect(JSON.parse(kv.getItem(PROFILE_KEY) as string).name).toBe("Player_1233");
    expect(new Leaderboard(kv).registered).toBe(true);
  });

  it("validates emails like the original", () => {
    expect(isValidEmail("a@b.co")).toBe(true);
    expect(isValidEmail("ab.co")).toBe(false);
    expect(isValidEmail("a@b@c.co")).toBe(false);
    expect(isValidEmail("a@.co")).toBe(false);
    expect(isValidEmail("a@bco")).toBe(false);
  });
});

describe("Combo", () => {
  it("follows the multiplier table and caps at 5", () => {
    expect([1, 2, 3, 4, 5, 10].map(Combo.multiplierFor)).toEqual([1, 1.2, 1.5, 1.8, 2.0, 4.0]);
    expect(Combo.multiplierFor(12)).toBeCloseTo(4.4);
    expect(Combo.multiplierFor(30)).toBe(5);
  });

  it("bonus = floor((mult − 1) × 50); milestones; expiry after 4 s", () => {
    const c = new Combo();
    let ended = -1;
    c.onEnd = (n) => (ended = n);
    c.register();
    c.register();
    const r = c.register();
    expect(r.bonus).toBe(25);
    expect(r.milestone).toBe("Nice!");
    c.update(2.6);
    expect(c.warning).toBe(true);
    c.update(1.5);
    expect(c.active).toBe(false);
    expect(ended).toBe(3);
  });
});

describe("Daily challenge", () => {
  it("is deterministic per date and uses the 7 templates", () => {
    expect(challengeFor("2026-01-02")).toEqual(challengeFor("2026-01-02"));
    expect(CHALLENGE_TEMPLATES.length).toBe(7);
    const seen = new Set<string>();
    for (let d = 1; d <= 60; d++) seen.add(challengeFor(`2026-03-${String(d).padStart(2, "0")}`).type);
    expect(seen.size).toBeGreaterThanOrEqual(5);
    const c = challengeFor("2026-05-05");
    const t = CHALLENGE_TEMPLATES.find((x) => x.type === c.type)!;
    expect(c.target).toBeGreaterThanOrEqual(t.min);
    expect(c.target).toBeLessThanOrEqual(t.max);
    expect(c.reward).toBe(t.baseReward + c.target * 10);
  });

  it("streaks: first play 1, next day +1, gap resets", () => {
    expect(nextStreak(0, "", "2026-01-10")).toBe(1);
    expect(nextStreak(4, "2026-01-09", "2026-01-10")).toBe(5);
    expect(nextStreak(4, "2026-01-07", "2026-01-10")).toBe(1);
    expect(nextStreak(4, "2026-01-10", "2026-01-10")).toBe(4);
    expect(yesterdayOf("2026-03-01")).toBe("2026-02-28");
    expect(streakBonus(3)).toBeCloseTo(1.2);
  });

  it("RNG helpers are stable", () => {
    expect(fnv1a("")).toBe(0x811c9dc5);
    const a = mulberry32(5);
    const b = mulberry32(5);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe("Session scoring", () => {
  const fresh = (): Session => new Session(defaultSave(), new Date(2026, 0, 10, 12));

  it("mouse catches add 100 + combo bonus and count toward achievements", () => {
    const s = fresh();
    s.mouseCaught(0, 0);
    s.mouseCaught(0, 0);
    expect(s.score).toBe(100 + 110);
    const ev = s.drain();
    expect(ev.some((e) => e.type === "achievement" && e.def.id === "first_catch")).toBe(true);
  });

  it("room completion: 500 + 10 per whole second left; Felicia activates", () => {
    const s = fresh();
    s.roomCompleted("cheese", 100.5, true);
    expect(s.score).toBeGreaterThanOrEqual(500 + 190);
    expect(s.feliciaActive).toBe(true);
    expect(s.stats.flawless_rooms).toBe(1);
  });

  it("love win: 1000 × 2 when doubled, +1 life, tier up (capped)", () => {
    const s = fresh();
    const before = s.score;
    s.loveWon(true);
    expect(s.score - before).toBeGreaterThanOrEqual(2000);
    expect(s.lives).toBe(10);
    expect(s.tier).toBe(1);
    s.loveWon(false);
    s.loveWon(false);
    s.loveWon(false);
    expect(s.tier).toBe(3);
  });

  it("lives: 9 to start, game over at 0", () => {
    const s = fresh();
    for (let i = 0; i < 8; i++) expect(s.loseLife()).toBe(false);
    expect(s.loseLife()).toBe(true);
  });

  it("endGame folds stats into all-time totals and reports a new high", () => {
    const save = defaultSave();
    const s = new Session(save, new Date(2026, 0, 10, 12));
    s.mouseCaught(0, 0);
    const r = s.endGame();
    expect(r).toEqual({ newHigh: true, firstScore: true });
    expect(save.high_score).toBe(100);
    expect(save.stats_all_time.total_games_played).toBe(1);
    expect(save.stats_all_time.total_mice_caught).toBe(1);
  });

  it("night owl unlocks between 00:00 and 04:00", () => {
    const save = defaultSave();
    const s = new Session(save, new Date(2026, 0, 10, 2));
    s.startVisit(new Date(2026, 0, 10, 2));
    expect(s.drain().some((e) => e.type === "achievement" && e.def.id === "night_owl")).toBe(true);
  });

  it("has all 24 achievements", () => {
    expect(ACHIEVEMENTS.length).toBe(24);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(24);
  });
});
