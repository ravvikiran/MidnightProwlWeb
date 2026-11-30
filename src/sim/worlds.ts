import { ROOM_IDS, type RoomId, type Tier } from "./constants";
import { HubWorld } from "./hub";
import { type Rng, pick } from "./rng";
import { AquariumWorld } from "./rooms/aquarium";
import { AviaryWorld } from "./rooms/aviary";
import { CheeseWorld } from "./rooms/cheese";
import { KennelWorld } from "./rooms/kennel";
import { LibraryWorld } from "./rooms/library";
import { LoveWorld } from "./rooms/love";
import { TutorialWorld } from "./tutorial";
import type { RoomWorld, World } from "./world";

export type WorldKind = "hub" | "love" | "tutorial" | RoomId;

export function createRoom(room: RoomId, tier: Tier, rng: Rng): RoomWorld {
  switch (room) {
    case "cheese": return new CheeseWorld(tier, rng);
    case "library": return new LibraryWorld(tier, rng);
    case "kennel": return new KennelWorld(tier, rng);
    case "aquarium": return new AquariumWorld(tier, rng);
    case "aviary": return new AviaryWorld(tier, rng);
  }
}

export function createWorld(kind: WorldKind, tier: Tier, rng: Rng, feliciaActive = false): World {
  switch (kind) {
    case "hub": return new HubWorld(tier, rng, feliciaActive);
    case "love": return new LoveWorld(tier, rng);
    case "tutorial": return new TutorialWorld(tier, rng);
    default: return createRoom(kind, tier, rng);
  }
}

/** A minigame chosen uniformly at random [src]. */
export const randomRoom = (rng: Rng): RoomId => pick(rng, ROOM_IDS);
