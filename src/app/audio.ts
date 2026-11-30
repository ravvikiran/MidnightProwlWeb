import type { SfxName } from "../sim/events";

export type MusicKey = "title" | "alleyway" | "minigame" | "love_game" | "game_over";

const SFX: readonly SfxName[] = [
  "jump", "land", "hurt", "catch_mouse", "dog_bark", "broom_sweep", "vase_break",
  "splash", "meow_death", "eel_zap", "achievement", "powerup", "ui_click", "ui_confirm",
];

const VOICES = 8;
const CROSSFADE = 1.0;

/**
 * Web Audio with an 8-voice SFX pool and 1 s music crossfades. Unlocks on the first user gesture
 * (browsers block audio before that). Missing or undecodable files are skipped silently.
 */
export class Audio {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer | null>();
  private voices: AudioBufferSourceNode[] = [];
  private music: { key: MusicKey; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private wantedMusic: MusicKey | null = null;
  private loading = new Map<string, Promise<AudioBuffer | null>>();

  constructor(private readonly base: string, private sfxVolume: number, private musicVolume: number) {
    const unlock = (): void => {
      this.unlock();
      if (this.ctx?.state === "running") {
        window.removeEventListener("pointerdown", unlock, true);
        window.removeEventListener("keydown", unlock, true);
      }
    };
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend().catch(() => undefined);
      else void this.ctx.resume().catch(() => undefined);
    });
  }

  get unlocked(): boolean {
    return this.ctx?.state === "running";
  }

  private unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxVolume;
        this.sfxGain.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicVolume;
        this.musicGain.connect(this.ctx.destination);
        for (const s of SFX) void this.load(`sfx/${s}`);
      }
      if (this.ctx.state !== "running") void this.ctx.resume().catch(() => undefined);
      if (this.wantedMusic && !this.music) this.playMusic(this.wantedMusic);
    } catch {
      /* audio unavailable: play silently */
    }
  }

  private load(path: string): Promise<AudioBuffer | null> {
    const existing = this.loading.get(path);
    if (existing) return existing;
    const p = (async (): Promise<AudioBuffer | null> => {
      if (!this.ctx) return null;
      try {
        const res = await fetch(`${this.base}audio/${path}.ogg`);
        if (!res.ok) return null;
        const data = await res.arrayBuffer();
        return await this.ctx.decodeAudioData(data);
      } catch {
        return null;
      }
    })().then((b) => {
      this.buffers.set(path, b);
      return b;
    });
    this.loading.set(path, p);
    return p;
  }

  play(name: SfxName, volume = 1): void {
    const ctx = this.ctx;
    const buf = this.buffers.get(`sfx/${name}`);
    if (!ctx || !buf || !this.sfxGain || ctx.state !== "running") return;
    if (this.voices.length >= VOICES) {
      try { this.voices.shift()?.stop(); } catch { /* already stopped */ }
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = volume;
    src.connect(g).connect(this.sfxGain);
    src.onended = () => {
      this.voices = this.voices.filter((v) => v !== src);
    };
    this.voices.push(src);
    src.start();
  }

  playMusic(key: MusicKey): void {
    this.wantedMusic = key;
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    if (this.music?.key === key) return;
    void this.load(`music/${key}`).then((buf) => {
      if (this.wantedMusic !== key || !this.musicGain) return;
      if (this.music?.key === key) return; // another pending call already started this track
      const now = ctx.currentTime;
      const old = this.music;
      if (old) {
        old.gain.gain.cancelScheduledValues(now);
        old.gain.gain.setValueAtTime(old.gain.gain.value, now);
        old.gain.gain.linearRampToValueAtTime(0, now + CROSSFADE);
        try { old.src.stop(now + CROSSFADE + 0.05); } catch { /* stopped */ }
        this.music = null;
      }
      if (!buf) return; // no music file yet: silence
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(1, now + CROSSFADE);
      src.connect(gain).connect(this.musicGain);
      src.start();
      this.music = { key, src, gain };
    });
  }

  setVolumes(sfx: number, music: number): void {
    this.sfxVolume = sfx;
    this.musicVolume = music;
    if (this.sfxGain) this.sfxGain.gain.value = sfx;
    if (this.musicGain) this.musicGain.gain.value = music;
  }
}

/** navigator.vibrate patterns (spec §10). */
export const HAPTIC = { light: 20, medium: 40, heavy: 80, success: [30, 60, 30], death: 200 } as const;

export function vibrate(enabled: boolean, pattern: number | readonly number[]): void {
  if (!enabled || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern as number | number[]);
  } catch {
    /* not allowed */
  }
}
