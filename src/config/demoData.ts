/** Sample players for the demo data (npm run db:demo). Names from previous years; every result is invented. */
export const demoPlayers: readonly string[] = [
  "spicychimis", "persistentlyoverpar", "corneliouspoon", "SWslinger", "JBair31", "cussingmussel", "Creags",
  "AZacOfAllTrades", "mharp", "wreckhockey", "Jakes123", "Albatrossity", "JDR9", "SRS_One", "methridge",
  "Cramptcm", "Biarritz", "Collya", "cstevens3407", "n_Szub", "Plumb Bob", "Muskie41", "beaumeyer", "ek365210",
  "pjsutherland", "waver82", "auribe14", "Gobrownies09", "Jacobsoderberg", "mkmordar", "racole212", "Conley76",
  "Jack67",
];

/** Relative match volume by month, January first. Ohio winters are slow. Tune here. */
export const demoMonthWeights: readonly number[] = [0.15, 0.15, 0.5, 1, 1.5, 1.6, 1.6, 1.5, 1.3, 1, 0.5, 0.2];

/** Roughly how many ordinary matches the whole group plays in one season. Tune here. */
export const demoMatchesPerSeason = 170;

export const demoCourses: readonly string[] = [
  "Turnberry", "Ohio State Scarlet", "Ohio State Gray", "Manakiki", "Sleepy Hollow", "Boulder Creek", "Fowler's Mill",
  "Stonelick Hills", "Aston Oaks", "Heatherwoode", "Cooks Creek", "Darby Creek", "Red Hawk Run", "Maumee Bay",
  "Eaglesticks", "Longaberger", "Shaker Run", "Yankee Trace", "The Virtues", "Windmill Lakes",
];
