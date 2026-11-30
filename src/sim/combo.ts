import { COMBO } from "./constants";

export interface CatchResult {
  combo: number;
  multiplier: number;
  bonus: number;
  milestone: string | null;
}

/** [src] combo_manager.gd: consecutive catches inside a 4 s window build a multiplier. */
export class Combo {
  count = 0;
  multiplier = 1;
  timer = 0;
  active = false;
  bestThisSession = 0;
  private bonusTotal = 0;
  /** Called when a running combo expires: (final count, total bonus). */
  onEnd: ((count: number, bonus: number) => void) | null = null;

  static multiplierFor(count: number): number {
    const fromTable = COMBO.TABLE[count];
    if (fromTable !== undefined) return fromTable;
    if (count > 10) return Math.min(4.0 + (count - 10) * 0.2, COMBO.MAX_MULTIPLIER);
    return 1;
  }

  register(): CatchResult {
    this.count += 1;
    this.timer = COMBO.WINDOW;
    this.multiplier = Combo.multiplierFor(this.count);
    this.active = true;
    // The epsilon stops float error turning (1.2 − 1) × 50 = 9.999… into 9.
    const bonus = Math.floor((this.multiplier - 1) * 50 + 1e-9);
    this.bonusTotal += bonus;
    this.bestThisSession = Math.max(this.bestThisSession, this.count);
    return { combo: this.count, multiplier: this.multiplier, bonus, milestone: COMBO.MILESTONES[this.count] ?? null };
  }

  update(dt: number): void {
    if (!this.active) return;
    this.timer -= dt;
    if (this.timer <= 0) this.end();
  }

  get fraction(): number {
    return this.active ? Math.max(0, Math.min(1, this.timer / COMBO.WINDOW)) : 0;
  }

  get warning(): boolean {
    return this.active && this.timer <= COMBO.WARNING;
  }

  private end(): void {
    const count = this.count;
    const bonus = this.bonusTotal;
    this.active = false;
    this.count = 0;
    this.multiplier = 1;
    this.bonusTotal = 0;
    this.timer = 0;
    this.onEnd?.(count, bonus);
  }

  reset(): void {
    this.count = 0;
    this.multiplier = 1;
    this.timer = 0;
    this.active = false;
    this.bestThisSession = 0;
    this.bonusTotal = 0;
  }
}
