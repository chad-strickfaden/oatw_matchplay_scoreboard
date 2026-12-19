import type { BeltId, StartingChampions } from "./rules";

export interface SeedPlayer {
  username: string;
  displayName: string;
}

/** Regions and indexes are not seeded: the Commissioner enters them. */
export const seedPlayers: readonly SeedPlayer[] = [
  { username: "persistentlyoverpar", displayName: "persistentlyoverpar" },
  { username: "wreckhockey", displayName: "wreckhockey" },
  { username: "AZacOfAllTrades", displayName: "AZacOfAllTrades" },
  { username: "methridge", displayName: "methridge" },
  { username: "cussingmussel", displayName: "cussingmussel" },
  { username: "spicychimis", displayName: "spicychimis" },
];

export const seedBelts: readonly {
  id: BeltId;
  name: string;
  holderCount: number;
  sortOrder: number;
}[] = [
  { id: "world", name: "World", holderCount: 1, sortOrder: 1 },
  { id: "secondary", name: "Secondary", holderCount: 1, sortOrder: 2 },
  { id: "open", name: "Open", holderCount: 1, sortOrder: 3 },
  { id: "tag", name: "Tag Team", holderCount: 2, sortOrder: 4 },
];

export interface SeedChampion {
  beltId: BeltId;
  holders: string[];
  wonHow: string;
}

/** Starting champions per option. Everything not listed starts vacant. */
export const startingChampionOptions: Record<StartingChampions, SeedChampion[]> = {
  banana_republic: [
    { beltId: "world", holders: ["wreckhockey"], wonHow: "Banana Republic champ (beat AZacOfAllTrades 2&1 at Turnberry)" },
    {
      beltId: "tag",
      holders: ["wreckhockey", "AZacOfAllTrades"],
      wonHow: "Banana Republic champs (beat Pop City 1 up at Ohio State Scarlet, 80% handicap)",
    },
  ],
  last_bracket_champ: [
    { beltId: "world", holders: ["methridge"], wonHow: "Last match play bracket champion" },
  ],
};
