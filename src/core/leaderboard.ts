import { type KV, readRecovering, writeAtomic } from "./storage";

export const LEADERBOARD_KEY = "mp.leaderboard";
export const PROFILE_KEY = "mp.profile";
export const MAX_ENTRIES = 100; // [src]

export interface Entry {
  player_id: string;
  name: string;
  score: number;
  difficulty: string;
  date: string;
}

export interface Profile {
  id: string;
  name: string;
}

export type ShareResult = "share_sheet" | "clipboard" | "failed";

export const SHARE_MESSAGES: Readonly<Record<ShareResult, string>> = {
  share_sheet: "Opening share options…",
  clipboard: "Score copied to your clipboard",
  failed: "Couldn't share. Your browser blocked it.",
};

/** [src] leaderboard_manager.gd, per device. */
export class Leaderboard {
  entries: Entry[] = [];
  profile: Profile = { id: "", name: "" };
  /** The stored board existed but couldn't be read (not the same as "empty"). */
  loadFailed = false;

  constructor(private readonly kv: KV) {
    this.load();
  }

  private load(): void {
    const { data, notice } = readRecovering(this.kv, LEADERBOARD_KEY);
    this.loadFailed = notice === "reset";
    const rows = data?.["entries"];
    if (Array.isArray(rows)) {
      for (const r of rows) {
        if (r === null || typeof r !== "object") continue;
        const o = r as Record<string, unknown>;
        if (typeof o["score"] !== "number" || !Number.isFinite(o["score"])) continue;
        this.entries.push({
          player_id: String(o["player_id"] ?? ""),
          name: String(o["name"] ?? "Unknown"),
          score: Math.floor(o["score"] as number),
          difficulty: String(o["difficulty"] ?? ""),
          date: String(o["date"] ?? ""),
        });
      }
    }
    this.entries.sort((a, b) => b.score - a.score);
    const p = readRecovering(this.kv, PROFILE_KEY).data;
    if (p) this.profile = { id: String(p["id"] ?? ""), name: String(p["name"] ?? "") };
  }

  get registered(): boolean {
    return this.profile.id !== "";
  }

  register(name: string, email = ""): void {
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    this.profile = { name: cleanName, id: cleanEmail !== "" ? cleanEmail.toLowerCase() : cleanName.toLowerCase() };
    writeAtomic(this.kv, PROFILE_KEY, JSON.stringify(this.profile));
  }

  registerGuest(rng: () => number = Math.random): void {
    this.register(`Player_${Math.floor(rng() * 9999)}`);
  }

  /** Keeps one best entry per player. Returns the player's rank (1-based) or -1. */
  submit(score: number, difficulty: string, now = new Date()): number {
    if (!this.registered) return -1;
    const date = now.toISOString().slice(0, 16).replace("T", " ");
    const entry: Entry = { player_id: this.profile.id, name: this.profile.name, score, difficulty, date };
    const i = this.entries.findIndex((e) => e.player_id === this.profile.id);
    if (i < 0) this.entries.push(entry);
    else if (score > (this.entries[i] as Entry).score) this.entries[i] = entry;
    this.entries.sort((a, b) => b.score - a.score);
    this.entries = this.entries.slice(0, MAX_ENTRIES);
    writeAtomic(this.kv, LEADERBOARD_KEY, JSON.stringify({ version: 1, entries: this.entries }));
    this.loadFailed = false;
    return this.rank();
  }

  rank(id = this.profile.id): number {
    const i = this.entries.findIndex((e) => e.player_id === id);
    return i < 0 ? -1 : i + 1;
  }

  best(id = this.profile.id): number {
    return this.entries.find((e) => e.player_id === id)?.score ?? 0;
  }

  top(n = 20): Entry[] {
    return this.entries.slice(0, n);
  }

  shareText(score: number, rank: number): string {
    const r = rank > 0 ? ` I'm ranked #${rank}.` : "";
    return `I scored ${score} points in Midnight Prowl!${r} Can you beat me?`;
  }

  exportText(now = new Date()): string {
    const lines = ["=== MIDNIGHT PROWL LEADERBOARD ===", `Exported: ${now.toISOString().slice(0, 16).replace("T", " ")}`, `Total Players: ${this.entries.length}`, "", "RANK | PLAYER | SCORE | DIFFICULTY | DATE", "-----|--------|-------|------------|-----"];
    this.entries.forEach((e, i) => lines.push(`${String(i + 1).padStart(4)} | ${e.name} | ${e.score} | ${e.difficulty} | ${e.date}`));
    return lines.join("\n");
  }
}

export function isValidEmail(email: string): boolean {
  // [src] player_registration.gd rules
  if (email.length < 5 || email.length > 254) return false;
  const parts = email.split("@");
  if (parts.length !== 2) return false;
  const [local, domain] = parts as [string, string];
  if (local.length === 0 || local.length > 64) return false;
  if (domain.length < 3 || domain.length > 253 || !domain.includes(".")) return false;
  if (domain.startsWith(".") || domain.endsWith(".") || domain.startsWith("-") || domain.endsWith("-")) return false;
  return true;
}
