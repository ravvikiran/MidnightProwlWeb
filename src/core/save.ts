import { type KV, type LoadNotice, mergeTyped, readRecovering, writeAtomic } from "./storage";

export const SAVE_KEY = "mp.save";
export const SAVE_VERSION = 1;

export interface Settings {
  music_volume: number;
  sfx_volume: number;
  joystick_opacity: number;
  haptic_enabled: boolean;
  screen_shake_enabled: boolean;
  show_combo_effects: boolean;
  show_particles: boolean;
  reduce_motion: boolean;
  /** Set once from prefers-reduced-motion on the first visit, so the OS choice is respected. */
  reduce_motion_initialised: boolean;
  tutorial_completed: boolean;
}

export interface AllTimeStats {
  total_play_time_seconds: number;
  total_games_played: number;
  total_mice_caught: number;
  total_rooms_completed: number;
  total_love_games_won: number;
  total_deaths: number;
  total_jumps: number;
  best_combo: number;
  high_score: number;
  highest_difficulty: number;
  flawless_rooms: number;
  speed_completions: number;
  night_plays: number;
  [key: string]: number; // rooms_<id>, deaths_by_<cause>
}

export interface SaveData {
  save_version: number;
  high_score: number;
  settings: Settings;
  achievements_unlocked: Record<string, number>;
  daily_streak: number;
  last_play_date: string;
  daily_completed_date: string;
  stats_all_time: AllTimeStats;
}

export const defaultSave = (): SaveData => ({
  save_version: SAVE_VERSION,
  high_score: 0,
  settings: {
    music_volume: 0.8,
    sfx_volume: 1.0,
    joystick_opacity: 0.6,
    haptic_enabled: true,
    screen_shake_enabled: true,
    show_combo_effects: true,
    show_particles: true,
    reduce_motion: false,
    reduce_motion_initialised: false,
    tutorial_completed: false,
  },
  achievements_unlocked: {},
  daily_streak: 0,
  last_play_date: "",
  daily_completed_date: "",
  stats_all_time: {
    total_play_time_seconds: 0,
    total_games_played: 0,
    total_mice_caught: 0,
    total_rooms_completed: 0,
    total_love_games_won: 0,
    total_deaths: 0,
    total_jumps: 0,
    best_combo: 0,
    high_score: 0,
    highest_difficulty: 0,
    flawless_rooms: 0,
    speed_completions: 0,
    night_plays: 0,
    rooms_cheese: 0,
    rooms_library: 0,
    rooms_kennel: 0,
    rooms_aquarium: 0,
    rooms_aviary: 0,
  },
});

export class SaveStore {
  data: SaveData;
  private notice: LoadNotice;

  constructor(private readonly kv: KV) {
    const { data, notice } = readRecovering(kv, SAVE_KEY);
    this.data = mergeTyped(defaultSave(), data);
    this.notice = notice;
  }

  /** What to tell the player about the last load, once. */
  consumeNotice(): LoadNotice {
    const n = this.notice;
    this.notice = "none";
    return n;
  }

  save(): boolean {
    this.data.save_version = SAVE_VERSION;
    return writeAtomic(this.kv, SAVE_KEY, JSON.stringify(this.data));
  }

  get settings(): Settings {
    return this.data.settings;
  }
}
