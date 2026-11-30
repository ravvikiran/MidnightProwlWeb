/**
 * Game tuning. Values marked [src] are copied from the Godot original and are the design:
 * change them only after a playtest. See web-port/WEB_PORT_SPEC.md.
 */

export const STEP = 1 / 60; // fixed simulation step (s)
export const WORLD_W = 1920;
export const WORLD_H = 1080;

/** Freddy [src] scripts/player/freddy.gd */
export const PLAYER = {
  W: 40,
  H: 60,
  GRAVITY: 980,
  MAX_FALL: 600,
  WALK: 200,
  RUN: 350,
  STAND_JUMP: -600, // [web] was -450 (Godot): felt tiny. Height now about 184 px
  RUN_JUMP: -680, // [web] was -520. Height about 236 px
  JUMP_CUT_VY: -220, // [web] releasing jump early caps the rise speed (variable height)
  JUMP_CUT_AFTER: 0.06, // [web] a tap shorter than this still gets a small hop
  COYOTE: 0.1, // [web] can still jump this long after walking off a ledge
  JUMP_BUFFER: 0.12, // [web] jump pressed just before landing still counts
  RUN_JUMP_H_BOOST: 1.4,
  RUN_THRESHOLD: 0.3,
  AIR_ACCEL_RISING: 200,
  AIR_ACCEL_FALLING: 150,
  SWIM_MAX: 250,
  SWIM_ACCEL: 400,
  SWIM_DRAG: 0.92, // per 1/60 s step without input
  HURT_TIME: 0.5,
  HURT_KNOCK_X: 200,
  HURT_KNOCK_Y: -300,
  INVULN_TIME: 1.5,
  DEAD_TIME: 1.0,
  DEAD_POP_Y: -200,
  DROP_HOLD: 0.15, // [web] hold Down this long to drop through a one-way platform
} as const;

/** Points [src] score_manager.gd */
export const POINTS = {
  MOUSE_CATCH: 100,
  MINIGAME_COMPLETE: 500,
  LOVE_GAME_COMPLETE: 1000,
  TIME_BONUS_PER_SECOND: 10,
  ROOM_TIME_LIMIT: 120,
} as const;

/** Combo [src] combo_manager.gd */
export const COMBO = {
  WINDOW: 4.0,
  WARNING: 1.5,
  MAX_MULTIPLIER: 5.0,
  TABLE: [1.0, 1.0, 1.2, 1.5, 1.8, 2.0, 2.3, 2.6, 3.0, 3.5, 4.0] as readonly number[], // index = count
  MILESTONES: { 3: "Nice!", 5: "Super!", 7: "Amazing!", 10: "INCREDIBLE!", 15: "UNSTOPPABLE!", 20: "LEGENDARY!" } as Readonly<Record<number, string>>,
} as const;

export const START_LIVES = 9; // [src]
export const MAX_LIVES_SHOWN = 15; // [src] HUD cap

export const TIER_NAMES = ["Kitten", "House Cat", "Tomcat", "Alley Cat"] as const;
export type Tier = 0 | 1 | 2 | 3;

/** Difficulty table [src] difficulty_manager.gd (index = tier). */
export const DIFFICULTY = {
  trash_cans: [6, 5, 4, 3],
  dog_speed: [1.0, 1.3, 1.6, 2.0],
  dog_freq: [1.0, 1.2, 1.5, 1.8],
  eel_per_fish: [1, 1, 2, 2],
  spider_speed: [1.0, 1.3, 1.6, 2.0],
  cat_accuracy: [0.5, 0.65, 0.8, 0.95],
  mouse_speed: [1.0, 1.2, 1.4, 1.7],
  broom_speed: [1.0, 1.1, 1.3, 1.5],
  window_open_duration_min: [4.0, 3.5, 3.0, 2.5],
  window_open_duration_max: [8.0, 7.0, 6.0, 5.0],
} as const satisfies Record<string, readonly [number, number, number, number]>;

export type DifficultyKey = keyof typeof DIFFICULTY;
export const param = (key: DifficultyKey, tier: Tier): number => DIFFICULTY[key][tier];

/** Shared room hazards [src] minigame_room_base.gd */
export const BROOM = { SPEED: 180, CHASE_FACTOR: 0.7, PUSH_X: 400, PUSH_Y: -200, PRINT_SPACING: 40, MAX_PRINTS: 20, CLEAN_RADIUS: 20, W: 30, H: 80 } as const;
export const RUNNING_DOG = { SPEED: 250, LEFT: -80, RIGHT: 2000, W: 60, H: 40 } as const;

export type RoomId = "cheese" | "library" | "kennel" | "aquarium" | "aviary";
export const ROOM_IDS: readonly RoomId[] = ["cheese", "library", "kennel", "aquarium", "aviary"];
export const ROOM_NAMES: Readonly<Record<RoomId, string>> = {
  cheese: "Cheese Maze",
  library: "Library",
  kennel: "Kennel",
  aquarium: "Aquarium",
  aviary: "Aviary",
};
