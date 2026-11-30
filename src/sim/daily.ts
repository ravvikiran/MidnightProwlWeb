import { fnv1a, intRange, mulberry32 } from "./rng";

/** [src] daily_challenge.gd: one seeded challenge per calendar day, plus a play streak. */

export type ChallengeType = "catch_mice" | "combo_reach" | "flawless_room" | "speed_run" | "score_target" | "no_death_run" | "love_game_win";

interface Template {
  type: ChallengeType;
  name: string; // %d is replaced by the target
  description: string;
  icon: string;
  min: number;
  max: number;
  baseReward: number;
}

export const CHALLENGE_TEMPLATES: readonly Template[] = [
  { type: "catch_mice", name: "Catch %d mice", description: "Show those mice who's boss!", icon: "🐭", min: 5, max: 15, baseReward: 200 },
  { type: "combo_reach", name: "Reach a %dx combo", description: "Keep the catches coming!", icon: "⚡", min: 3, max: 8, baseReward: 300 },
  { type: "flawless_room", name: "Flawless completion", description: "Complete a minigame without taking damage", icon: "🛡️", min: 1, max: 1, baseReward: 500 },
  { type: "speed_run", name: "Speed Run (under %ds)", description: "Finish a room fast!", icon: "⏱️", min: 45, max: 90, baseReward: 400 },
  { type: "score_target", name: "Score %d points", description: "Rack up those points!", icon: "⭐", min: 1000, max: 5000, baseReward: 250 },
  { type: "no_death_run", name: "Survive %d rooms", description: "Don't lose a life!", icon: "💪", min: 2, max: 5, baseReward: 350 },
  { type: "love_game_win", name: "Win Felicia's heart", description: "Complete the Love Game", icon: "💕", min: 1, max: 1, baseReward: 400 },
];

export interface Challenge {
  type: ChallengeType;
  name: string;
  description: string;
  icon: string;
  target: number;
  reward: number;
  date: string;
}

export const dateString = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function yesterdayOf(today: string): string {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d - 1, 12); // midday avoids DST edge cases
  return dateString(date);
}

export function challengeFor(date: string): Challenge {
  const rng = mulberry32(fnv1a(date));
  const t = CHALLENGE_TEMPLATES[intRange(rng, 0, CHALLENGE_TEMPLATES.length - 1)]!;
  const target = intRange(rng, t.min, t.max);
  return {
    type: t.type,
    name: t.name.includes("%d") ? t.name.replace("%d", String(target)) : t.name,
    description: t.description,
    icon: t.icon,
    target,
    reward: t.baseReward + target * 10,
    date,
  };
}

/** Streak after visiting on `today`, given the stored streak and last play date. */
export function nextStreak(streak: number, lastPlay: string, today: string): number {
  if (lastPlay === "") return 1;
  if (lastPlay === today) return Math.max(1, streak);
  return lastPlay === yesterdayOf(today) ? streak + 1 : 1;
}

export const streakBonus = (streak: number): number => 1 + (Math.max(1, streak) - 1) * 0.1;

/** Session counters the daily challenge reads from. */
export interface DailyProgress {
  mice: number;
  bestCombo: number;
  flawless: number;
  fastestRoom: number;
  roomsWithoutDeath: number;
  loveWins: number;
  score: number;
}

export const emptyDailyProgress = (): DailyProgress => ({
  mice: 0, bestCombo: 0, flawless: 0, fastestRoom: Infinity, roomsWithoutDeath: 0, loveWins: 0, score: 0,
});

export function progressValue(c: Challenge, p: DailyProgress): number {
  switch (c.type) {
    case "catch_mice": return p.mice;
    case "combo_reach": return p.bestCombo;
    case "flawless_room": return p.flawless;
    case "speed_run": return p.fastestRoom <= c.target ? 1 : 0;
    case "score_target": return p.score;
    case "no_death_run": return p.roomsWithoutDeath;
    case "love_game_win": return p.loveWins;
  }
}

/** Speed runs show 0/1; everything else counts up to the target. */
export const progressTarget = (c: Challenge): number => (c.type === "speed_run" ? 1 : c.target);
