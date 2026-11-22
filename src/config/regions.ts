import type { Region } from "./rules";

/** Five home regions, used for filters and the cross-region and road-defense rules. [CONFIG]: the group may redraw them. */
export const REGIONS: Record<Region, { label: string; cities: string }> = {
  northeast: { label: "Northeast", cities: "Cleveland, Akron, Canton, Youngstown" },
  southwest: { label: "Southwest", cities: "Cincinnati, Dayton" },
  central: { label: "Central", cities: "Columbus" },
  northwest: { label: "Northwest", cities: "Toledo, Findlay, Lima" },
  southeast: { label: "Southeast", cities: "Athens, Zanesville, Marietta" },
};

export const REGION_IDS = Object.keys(REGIONS) as Region[];

export const isRegion = (v: string | undefined | null): v is Region =>
  !!v && Object.prototype.hasOwnProperty.call(REGIONS, v);
