/** [src] achievement_manager.gd: 24 achievements, each unlocked when a stat reaches a target. */

export type StatKey =
  | "total_mice_caught" | "best_combo" | "highest_difficulty" | "flawless_rooms" | "love_games_won"
  | "high_score" | "total_games_played" | "daily_streak" | "speed_completions" | "night_plays";

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  stat: StatKey;
  target: number;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: "first_catch", name: "First Catch", description: "Catch your first mouse", icon: "🐭", stat: "total_mice_caught", target: 1 },
  { id: "mouse_hunter", name: "Mouse Hunter", description: "Catch 25 mice total", icon: "🎯", stat: "total_mice_caught", target: 25 },
  { id: "cat_supreme", name: "Cat Supreme", description: "Catch 100 mice total", icon: "👑", stat: "total_mice_caught", target: 100 },
  { id: "mouse_legend", name: "Mouse Legend", description: "Catch 500 mice total", icon: "🏆", stat: "total_mice_caught", target: 500 },
  { id: "combo_starter", name: "Combo Starter", description: "Get a 3x combo", icon: "⚡", stat: "best_combo", target: 3 },
  { id: "combo_master", name: "Combo Master", description: "Get a 5x combo", icon: "🔥", stat: "best_combo", target: 5 },
  { id: "combo_king", name: "Combo King", description: "Get a 10x combo", icon: "💥", stat: "best_combo", target: 10 },
  { id: "house_cat_rank", name: "House Cat", description: "Reach House Cat difficulty", icon: "🏠", stat: "highest_difficulty", target: 1 },
  { id: "tomcat_rank", name: "Tomcat", description: "Reach Tomcat difficulty", icon: "😼", stat: "highest_difficulty", target: 2 },
  { id: "alley_cat_rank", name: "Alley Cat", description: "Reach Alley Cat difficulty", icon: "🐱", stat: "highest_difficulty", target: 3 },
  { id: "survivor", name: "Survivor", description: "Complete a minigame without taking damage", icon: "🛡️", stat: "flawless_rooms", target: 1 },
  { id: "untouchable", name: "Untouchable", description: "Complete 5 minigames without damage", icon: "✨", stat: "flawless_rooms", target: 5 },
  { id: "first_love", name: "First Love", description: "Complete the Love Game for the first time", icon: "💕", stat: "love_games_won", target: 1 },
  { id: "romantic", name: "Romantic", description: "Win the Love Game 10 times", icon: "💖", stat: "love_games_won", target: 10 },
  { id: "score_1000", name: "Getting Started", description: "Score 1,000 points in a single game", icon: "⭐", stat: "high_score", target: 1000 },
  { id: "score_5000", name: "Score Master", description: "Score 5,000 points in a single game", icon: "🌟", stat: "high_score", target: 5000 },
  { id: "score_10000", name: "Legendary Score", description: "Score 10,000 points in a single game", icon: "💫", stat: "high_score", target: 10000 },
  { id: "dedicated", name: "Dedicated", description: "Play 10 games total", icon: "🎮", stat: "total_games_played", target: 10 },
  { id: "veteran", name: "Veteran", description: "Play 50 games total", icon: "🎖️", stat: "total_games_played", target: 50 },
  { id: "daily_visitor", name: "Daily Visitor", description: "Play 3 days in a row", icon: "📅", stat: "daily_streak", target: 3 },
  { id: "week_warrior", name: "Week Warrior", description: "Play 7 days in a row", icon: "🗓️", stat: "daily_streak", target: 7 },
  { id: "month_master", name: "Month Master", description: "Play 30 days in a row", icon: "📆", stat: "daily_streak", target: 30 },
  { id: "speed_demon", name: "Speed Demon", description: "Complete a minigame in under 30 seconds", icon: "⚡", stat: "speed_completions", target: 1 },
  { id: "night_owl", name: "Night Owl", description: "Play between midnight and 4 AM", icon: "🦉", stat: "night_plays", target: 1 },
];

/** Returns the achievements newly unlocked by this stat value. Mutates `unlocked`. */
export function checkStat(stat: StatKey, value: number, unlocked: Record<string, number>, now = Date.now()): AchievementDef[] {
  const fresh: AchievementDef[] = [];
  for (const a of ACHIEVEMENTS) {
    if (a.stat !== stat || unlocked[a.id] !== undefined) continue;
    if (value >= a.target) {
      unlocked[a.id] = now;
      fresh.push(a);
    }
  }
  return fresh;
}
