import { ACHIEVEMENTS, type AchievementDef, type StatKey, checkStat } from "./achievements";
import { Combo } from "./combo";
import { POINTS, START_LIVES, TIER_NAMES, type RoomId, type Tier } from "./constants";
import { type Challenge, type DailyProgress, challengeFor, dateString, emptyDailyProgress, nextStreak, progressTarget, progressValue, streakBonus } from "./daily";
import type { SaveData } from "../core/save";

/** Feedback the session asks the presentation layer to show. */
export type SessionEvent =
  | { type: "scorePop"; x: number; y: number; amount: number }
  | { type: "comboText"; x: number; y: number; count: number }
  | { type: "comboMilestone"; count: number; label: string }
  | { type: "achievement"; def: AchievementDef }
  | { type: "dailyComplete"; challenge: Challenge; reward: number }
  | { type: "levelUp" }
  | { type: "lifeGained" };

export interface SessionStats {
  score: number;
  mice_caught: number;
  rooms_completed: number;
  love_games_won: number;
  deaths: number;
  best_combo: number;
  time_played: number;
  jumps: number;
  damage_taken: number;
  flawless_rooms: number;
  fastest_room_time: number;
}

const emptySession = (): SessionStats => ({
  score: 0, mice_caught: 0, rooms_completed: 0, love_games_won: 0, deaths: 0, best_combo: 0,
  time_played: 0, jumps: 0, damage_taken: 0, flawless_rooms: 0, fastest_room_time: Infinity,
});

/** One run of the game (Title → … → Game Over) plus the persistent progression it feeds. */
export class Session {
  score = 0;
  lives = START_LIVES;
  tier: Tier = 0;
  feliciaActive = false;
  readonly combo = new Combo();
  stats: SessionStats = emptySession();
  daily: Challenge;
  dailyProgress: DailyProgress = emptyDailyProgress();
  dailyDone: boolean;
  private out: SessionEvent[] = [];

  constructor(private readonly save: SaveData, now = new Date()) {
    const today = dateString(now);
    this.daily = challengeFor(today);
    this.dailyDone = save.daily_completed_date === today;
  }

  /** Call once per visit: updates the play streak and time-of-day achievements. */
  startVisit(now = new Date()): void {
    const today = dateString(now);
    if (this.save.last_play_date !== today) {
      this.save.daily_streak = nextStreak(this.save.daily_streak, this.save.last_play_date, today);
      this.save.last_play_date = today;
    }
    if (now.getHours() < 4) {
      this.check("night_plays", this.bumpAllTime("night_plays", 1));
    }
    this.check("daily_streak", this.save.daily_streak);
  }

  get streak(): number {
    return Math.max(1, this.save.daily_streak);
  }
  get tierName(): string {
    return TIER_NAMES[this.tier];
  }
  get highScore(): number {
    return Math.max(this.save.high_score, this.score);
  }

  /** A new game: everything per-run resets. */
  newGame(): void {
    this.score = 0;
    this.lives = START_LIVES;
    this.tier = 0;
    this.feliciaActive = false;
    this.combo.reset();
    this.stats = emptySession();
    this.dailyProgress = emptyDailyProgress();
  }

  update(dt: number): void {
    this.combo.update(dt);
    this.stats.time_played += dt;
  }

  drain(): SessionEvent[] {
    const e = this.out;
    this.out = [];
    return e;
  }

  // --- scoring --------------------------------------------------------------

  addPoints(amount: number): void {
    this.score += amount;
    this.stats.score = this.score;
    this.dailyProgress.score = this.score;
    this.checkDaily();
  }

  mouseCaught(x: number, y: number): void {
    const r = this.combo.register();
    const amount = POINTS.MOUSE_CATCH + r.bonus;
    this.addPoints(amount);
    this.out.push({ type: "scorePop", x, y: y - 30, amount });
    if (r.combo >= 2) this.out.push({ type: "comboText", x, y: y - 50, count: r.combo });
    if (r.milestone) this.out.push({ type: "comboMilestone", count: r.combo, label: r.milestone });
    this.stats.mice_caught += 1;
    this.stats.best_combo = Math.max(this.stats.best_combo, r.combo);
    this.dailyProgress.mice += 1;
    this.dailyProgress.bestCombo = Math.max(this.dailyProgress.bestCombo, r.combo);
    this.check("total_mice_caught", this.save.stats_all_time.total_mice_caught + this.stats.mice_caught);
    this.check("best_combo", r.combo);
    this.checkDaily();
  }

  jumped(): void {
    this.stats.jumps += 1;
  }

  damaged(): void {
    this.stats.damage_taken += 1;
  }

  died(cause: string): void {
    this.stats.deaths += 1;
    this.bumpAllTime(`deaths_by_${cause}`, 1);
    this.dailyProgress.roomsWithoutDeath = 0;
  }

  /** Lose a life. Returns true when the game is over. */
  loseLife(): boolean {
    this.lives -= 1;
    return this.lives <= 0;
  }

  roomCompleted(room: RoomId, seconds: number, flawless: boolean): void {
    this.addPoints(POINTS.MINIGAME_COMPLETE);
    const left = Math.max(0, POINTS.ROOM_TIME_LIMIT - seconds);
    this.addPoints(Math.floor(left) * POINTS.TIME_BONUS_PER_SECOND);
    this.stats.rooms_completed += 1;
    this.stats.fastest_room_time = Math.min(this.stats.fastest_room_time, seconds);
    this.bumpAllTime(`rooms_${room}`, 1);
    if (seconds < 30) this.check("speed_completions", this.bumpAllTime("speed_completions", 1));
    this.dailyProgress.fastestRoom = Math.min(this.dailyProgress.fastestRoom, seconds);
    this.dailyProgress.roomsWithoutDeath += 1;
    if (flawless) {
      this.stats.flawless_rooms += 1;
      this.dailyProgress.flawless += 1;
      this.check("flawless_rooms", this.bumpAllTime("flawless_rooms", 1));
    }
    this.feliciaActive = true;
    this.out.push({ type: "levelUp" });
    this.checkDaily();
  }

  loveWon(doubled: boolean): void {
    this.addPoints(POINTS.LOVE_GAME_COMPLETE * (doubled ? 2 : 1));
    this.lives += 1;
    this.feliciaActive = false;
    if (this.tier < 3) this.tier = (this.tier + 1) as Tier;
    this.stats.love_games_won += 1;
    this.dailyProgress.loveWins += 1;
    this.check("love_games_won", this.bumpAllTime("love_games_won", 1));
    const all = this.save.stats_all_time;
    if (this.tier > all.highest_difficulty) {
      all.highest_difficulty = this.tier;
      this.check("highest_difficulty", this.tier);
    }
    this.out.push({ type: "lifeGained" }, { type: "levelUp" });
    this.checkDaily();
  }

  /** Game over: fold the run into all-time totals. Returns whether this was a new high score
   *  and whether it was the player's first finished game. */
  endGame(): { newHigh: boolean; firstScore: boolean } {
    const all = this.save.stats_all_time;
    const firstScore = all.total_games_played === 0;
    all.total_games_played += 1;
    all.total_play_time_seconds += Math.floor(this.stats.time_played);
    all.total_mice_caught += this.stats.mice_caught;
    all.total_rooms_completed += this.stats.rooms_completed;
    all.total_love_games_won += this.stats.love_games_won;
    all.total_deaths += this.stats.deaths;
    all.total_jumps += this.stats.jumps;
    all.best_combo = Math.max(all.best_combo, this.stats.best_combo);
    const newHigh = this.score > this.save.high_score;
    if (newHigh) this.save.high_score = this.score;
    all.high_score = Math.max(all.high_score, this.score);
    this.check("high_score", this.score);
    this.check("total_games_played", all.total_games_played);
    return { newHigh: newHigh && this.score > 0, firstScore: firstScore && this.score > 0 };
  }

  // --- daily -----------------------------------------------------------------

  get dailyCurrent(): number {
    return Math.min(progressValue(this.daily, this.dailyProgress), progressTarget(this.daily));
  }
  get dailyTarget(): number {
    return progressTarget(this.daily);
  }

  private checkDaily(): void {
    if (this.dailyDone) return;
    if (progressValue(this.daily, this.dailyProgress) < progressTarget(this.daily)) return;
    this.dailyDone = true;
    this.save.daily_completed_date = this.daily.date;
    const reward = Math.floor(this.daily.reward * streakBonus(this.streak));
    this.out.push({ type: "dailyComplete", challenge: this.daily, reward }, { type: "levelUp" });
    this.score += reward; // not via addPoints: a reward must not re-trigger the check
    this.stats.score = this.score;
  }

  // --- achievements ------------------------------------------------------------

  private bumpAllTime(key: string, by: number): number {
    const all = this.save.stats_all_time;
    all[key] = (all[key] ?? 0) + by;
    return all[key] as number;
  }

  private check(stat: StatKey, value: number): void {
    for (const def of checkStat(stat, value, this.save.achievements_unlocked)) this.out.push({ type: "achievement", def });
  }

  get achievementsUnlocked(): number {
    return ACHIEVEMENTS.filter((a) => this.save.achievements_unlocked[a.id] !== undefined).length;
  }
}
