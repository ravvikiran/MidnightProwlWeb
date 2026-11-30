/** Things the simulation reports. The renderer turns them into sound, haptics and effects;
 *  the session turns gameplay ones into points, stats and achievements. */

export type SimEvent =
  | { type: "jump"; x: number; y: number }
  | { type: "land"; x: number; y: number; speed: number }
  | { type: "hurt"; x: number; y: number }
  | { type: "die"; x: number; y: number; cause: string }
  | { type: "catch"; x: number; y: number; what: "mouse" | "fish" | "bird" }
  | { type: "objective"; x: number; y: number; done: number; total: number }
  | { type: "sfx"; name: SfxName }
  | { type: "splash"; x: number; y: number }
  | { type: "dogBark" }
  | { type: "windowOpened"; index: number }
  | { type: "broomSweep"; x: number; y: number }
  | { type: "knockedDown"; x: number; y: number }
  | { type: "giftDelivered"; x: number; y: number };

export type SfxName =
  | "jump" | "land" | "hurt" | "catch_mouse" | "dog_bark" | "broom_sweep" | "vase_break"
  | "splash" | "meow_death" | "eel_zap" | "achievement" | "powerup" | "ui_click" | "ui_confirm";

export class EventSink {
  private queue: SimEvent[] = [];
  emit(e: SimEvent): void {
    this.queue.push(e);
  }
  drain(): SimEvent[] {
    const out = this.queue;
    this.queue = [];
    return out;
  }
  peek(): readonly SimEvent[] {
    return this.queue;
  }
}
