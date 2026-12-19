/**
 * Copy-and-paste messages for the Discourse thread. The Commissioner can reword each one on the
 * templates page; placeholders in {braces} are filled in when the message is shown.
 */
export const TEMPLATE_IDS = ["challenge", "title_challenge", "result", "title_result", "missed_defense", "vacated"] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export interface TemplateSpec {
  label: string;
  /** When the site shows it. */
  shown: string;
  default: string;
  /** Placeholder name to what it stands for. */
  placeholders: Record<string, string>;
  /** Example values for the preview. */
  sample: Record<string, string>;
}

const LINK = "a link to the page on this site";

export const TEMPLATES: Record<TemplateId, TemplateSpec> = {
  challenge: {
    label: "Challenge",
    shown: "To the challenger, right after posting a challenge with no belt on the line.",
    default: "**CHALLENGE!** {opponents}, you have been called out by {challengers}. {match}, for ranking points.\n\nAccept or decline here: {link}",
    placeholders: { challengers: "the challenging side, with @ tags", opponents: "the challenged side, with @ tags", match: "the match type", link: LINK },
    sample: { challengers: "@methridge", opponents: "@Jack67", match: "Singles match", link: "https://belts.example/challenges" },
  },
  title_challenge: {
    label: "Title challenge",
    shown: "To the challenger, right after posting a challenge for a belt.",
    default: "**TITLE CHALLENGE!** {challengers} is coming for the **{belt}** belt. {opponents}, the clock is running. {match}.\n\nAccept or decline here: {link}",
    placeholders: { challengers: "the challenging side, with @ tags", opponents: "the belt holders, with @ tags", belt: "the belt name", match: "the match type", link: LINK },
    sample: { challengers: "@methridge", opponents: "@wreckhockey", belt: "World", match: "Singles match", link: "https://belts.example/challenges" },
  },
  result: {
    label: "Match result",
    shown: "To the reporter, right after posting a result with no belt on the line.",
    default: "**RESULT:** {result}{where}.\n\nRankings: {link}",
    placeholders: { result: "the result line, with @ tags", where: "\" at <course>\", or nothing when no course was entered", date: "the day it was played", link: LINK },
    sample: { result: "@methridge beat @Jack67 2&1", where: " at Turnberry", date: "Dec 19, 2026", link: "https://belts.example/rankings" },
  },
  title_result: {
    label: "Title match result",
    shown: "To the reporter, right after posting a title match result.",
    default: "**{belt} TITLE MATCH:** {result}{where}.\n\nYour {belt} champion: {champion}\n\nThe belts: {link}",
    placeholders: { belt: "the belt name", result: "the result line, with @ tags", champion: "who holds the belt after the match", where: "\" at <course>\", or nothing", date: "the day it was played", link: LINK },
    sample: { belt: "World", result: "@methridge beat @wreckhockey 1 up", champion: "@methridge", where: " at Ohio State Scarlet", date: "Dec 19, 2026", link: "https://belts.example/" },
  },
  missed_defense: {
    label: "Missed defense",
    shown: "To the Commissioner, right after recording a missed World defense.",
    default: "**MISSED DEFENSE.** {champ} did not defend the **{belt}** belt by {date} and has been stripped. {contender} is your new {belt} champion.\n\nThe belts: {link}",
    placeholders: { champ: "the champ who missed, with @ tags", contender: "the contender who takes the belt", belt: "the belt name", date: "the day the defense was due", link: LINK },
    sample: { champ: "@wreckhockey", contender: "@methridge", belt: "World", date: "Dec 19, 2026", link: "https://belts.example/" },
  },
  vacated: {
    label: "Belt vacated",
    shown: "To the Commissioner, right after vacating a belt.",
    default: "**The {belt} belt is vacant.** {holders} gave it up{reason}. The first sanctioned match for it wins it.\n\nThe belts: {link}",
    placeholders: { holders: "the former holders, with @ tags", belt: "the belt name", reason: "\" (<reason>)\", or nothing when no reason was given", link: LINK },
    sample: { holders: "@wreckhockey", belt: "World", reason: " (moved to Florida)", link: "https://belts.example/" },
  },
};

export const MAX_TEMPLATE_LENGTH = 2000;

export const isTemplateId = (s: string): s is TemplateId => (TEMPLATE_IDS as readonly string[]).includes(s);

/** Fills in the {placeholders}. Anything in braces that isn't a known placeholder is left as typed. */
export function renderTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (Object.hasOwn(values, key) ? values[key]! : whole));
}

/** Placeholders in the text that this template doesn't know, so a typo can be flagged before saving. */
export function unknownPlaceholders(id: TemplateId, template: string): string[] {
  const known = TEMPLATES[id].placeholders;
  return [...new Set([...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].filter((k) => !Object.hasOwn(known, k));
}

/** "@a and @b", the way a Discourse post tags people. */
export const mentions = (usernames: readonly string[]): string => usernames.map((u) => `@${u}`).join(" and ");

export function matchLabel(format: string, tagFormat: string | null): string {
  if (format === "singles") return "Singles match";
  if (format === "dual") return "Dual challenge (2 vs 2)";
  return tagFormat === "best_ball" ? "Tag team match, best ball" : tagFormat === "alt_shot" ? "Tag team match, alternate shot" : "Tag team match";
}
