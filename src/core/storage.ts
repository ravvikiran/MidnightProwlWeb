/**
 * Safe key/value persistence over localStorage (or any Storage-like object in tests).
 * - write: temp key -> read back and verify -> keep previous good value as .bak -> main key
 * - read: unparseable -> keep a .corrupt copy, fall back to .bak, else report a reset
 * Never throws: private mode, a full quota or a blocked storage just return false / defaults.
 */

export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryKV implements KV {
  readonly data = new Map<string, string>();
  /** Test hook: throw on writes (simulates a full quota). */
  failWrites = false;
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new DOMException("QuotaExceededError", "QuotaExceededError");
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

export function browserKV(): KV {
  try {
    const ls = globalThis.localStorage;
    const probe = "mp.__probe";
    ls.setItem(probe, "1");
    ls.removeItem(probe);
    return ls;
  } catch {
    return new MemoryKV(); // storage blocked: play on, nothing persists
  }
}

export type LoadNotice = "none" | "restored_backup" | "reset";

const tryParseObject = (text: string | null): Record<string, unknown> | null => {
  if (text === null || text === "") return null;
  try {
    const v: unknown = JSON.parse(text);
    return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

const safeGet = (kv: KV, key: string): string | null => {
  try {
    return kv.getItem(key);
  } catch {
    return null;
  }
};

export function writeAtomic(kv: KV, key: string, text: string, keepBackup = true): boolean {
  const tmp = `${key}.tmp`;
  try {
    kv.setItem(tmp, text);
    if (kv.getItem(tmp) !== text) {
      kv.removeItem(tmp);
      return false;
    }
    if (keepBackup) {
      const current = kv.getItem(key);
      // Never replace a good backup with a damaged value.
      if (current !== null && tryParseObject(current) !== null) kv.setItem(`${key}.bak`, current);
    }
    kv.setItem(key, text);
    kv.removeItem(tmp);
    return true;
  } catch {
    try { kv.removeItem(tmp); } catch { /* storage unusable */ }
    return false;
  }
}

/** Load an object, recovering from damage. `announce` records what the player should be told. */
export function readRecovering(kv: KV, key: string): { data: Record<string, unknown> | null; notice: LoadNotice } {
  const raw = safeGet(kv, key);
  if (raw === null) {
    const orphan = tryParseObject(safeGet(kv, `${key}.bak`));
    return orphan ? { data: orphan, notice: "restored_backup" } : { data: null, notice: "none" };
  }
  const parsed = tryParseObject(raw);
  if (parsed) return { data: parsed, notice: "none" };
  try { kv.setItem(`${key}.corrupt`, raw); } catch { /* keep going */ }
  const backup = tryParseObject(safeGet(kv, `${key}.bak`));
  return backup ? { data: backup, notice: "restored_backup" } : { data: null, notice: "reset" };
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * Deep-merge `loaded` over a defaults object by TYPE: a value whose type doesn't match the
 * default is ignored (a hand-edited "settings": 5 can't wipe the settings), objects merge
 * recursively, ints and floats are interchangeable. Keys absent from defaults are kept only when
 * the default is an empty "open" record (e.g. unlocked achievements).
 */
export function mergeTyped<T extends object>(defaults: T, loaded: unknown): T {
  const out = structuredClone(defaults) as Record<string, unknown>;
  if (loaded === null || typeof loaded !== "object" || Array.isArray(loaded)) return out as T;
  // A record whose defaults are all numbers (e.g. all-time stats) also keeps extra numeric keys
  // such as deaths_by_<cause>.
  const numericRecord = Object.values(out).length > 0 && Object.values(out).every(isNumber);
  for (const [k, v] of Object.entries(loaded as Record<string, unknown>)) {
    if (v === null || v === undefined) continue;
    if (!(k in out)) {
      if (numericRecord && isNumber(v)) out[k] = v;
      continue;
    }
    const d = out[k];
    if (isPlainObject(d)) {
      if (!isPlainObject(v)) continue;
      out[k] = Object.keys(d).length === 0 ? sanitizeOpenRecord(v) : mergeTyped(d, v);
    } else if (Array.isArray(d)) {
      if (Array.isArray(v)) out[k] = v;
    } else if (isNumber(d)) {
      if (isNumber(v)) out[k] = v;
    } else if (typeof d === typeof v) {
      out[k] = v;
    }
  }
  return out as T;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

function sanitizeOpenRecord(v: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) if (isNumber(val) || typeof val === "string" || typeof val === "boolean") out[k] = val;
  return out;
}
