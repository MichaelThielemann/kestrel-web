import { DATE_PROBES, INPUT_PROBES, type InputOutcome, type KnownDifference } from "@michaelthielemann/kestrel-contracts/testing/inputFields";
import { INPUT_FIELDS, keysOf, type InputFieldName } from "../../../../../e2e/inputs/kinds";
import { fieldIdOf, fieldsAt } from "./observe";
import { BLOCK, ENTRY, PLACES, ROW, SETTINGS, SINGLE, TRANSLATED, type Place } from "./site";
import { WAYS, type Way } from "./ways";

/** One cause: the outcome `probes` have in `fields` at `places`, by every one of `ways` that gets them there. */
interface Cause {
  places: readonly Place[];
  fields: readonly InputFieldName[];
  ways?: (way: Way) => boolean;
  probes: readonly string[];
  outcome: InputOutcome;
  reason: string;
}

const COLLECTIONS = [ENTRY, TRANSLATED, SINGLE, SETTINGS];
const FIELDS = keysOf(INPUT_FIELDS);
const judging = ({ takes }: Way): boolean => takes === "new";
const inAnotherLanguage = ({ name }: Way): boolean => /translat/.test(name);
const TEXT_FIELDS: readonly InputFieldName[] = ["text", "textLimit", "lines", "linesLimit", "prose"];
const EMPTIED = "An empty text is stored as `null`, and the answer shows that without a word about it. A localized text of an entry stays an empty text in every language but the default one, where `null` would show the text of the default language.";
/** The probes that send a text to a field without a limit. */
const TEXTS = INPUT_PROBES.filter(({ build }) => {
  const built = build({ id: "", source: "", kind: "", required: false, sample: "Text" });
  return "value" in built && typeof built.value === "string";
}).map(({ name }) => name);

const CAUSES: readonly Cause[] = [
  {
    places: COLLECTIONS,
    fields: FIELDS,
    probes: ["missing"],
    outcome: "changed: to null",
    reason: "A field of a collection is a column of its own and reads as `null` while it holds nothing. In a block and in a row a field without a value has no member.",
  },
  {
    places: COLLECTIONS,
    fields: ["page", "picture"],
    ways: judging,
    probes: TEXTS,
    outcome: "refused",
    reason: "A field of a collection takes the id of an entry that is there and nothing else. A block and a row take any text: the content of a page is sent as a whole, so a target somebody deleted meanwhile must not lock the save. The check before a page goes live names it.",
  },
  {
    places: PLACES.filter((place) => place !== ROW),
    fields: ["days", "hours", "link", "mail", "pageLink", "period", "phone", "webLink"],
    ways: ({ name }) => name.startsWith("imported over"),
    probes: ["object"],
    outcome: "changed: to null",
    reason: "A value that holds only members the site does not declare leaves nothing to write. An import over an entry leaves what the entry holds there and names the members in its report.",
  },
  ...[["ISO date", "2026-01-31"], ["ISO date and time", "2026-01-31T12:00:00Z"]].map(([probe = "", text = ""]): Cause => ({
    places: COLLECTIONS,
    fields: ["moment", "day"],
    probes: [probe],
    outcome: `changed: to ${Date.parse(text)}`,
    reason: "A date field of a collection takes an ISO text as a second form of input and stores the same instant in milliseconds. In a block and in a row a date is a number.",
  })),
  { places: PLACES.filter((place) => place !== TRANSLATED), fields: TEXT_FIELDS, probes: ["empty"], outcome: "changed: to null", reason: EMPTIED },
  { places: [TRANSLATED], fields: TEXT_FIELDS, ways: (way) => !inAnotherLanguage(way), probes: ["empty"], outcome: "changed: to null", reason: EMPTIED },
  {
    places: [BLOCK, ROW],
    fields: ["slug"],
    probes: ["empty"],
    outcome: "changed: to null",
    reason: "In a block and in a row an emptied address is an emptied text and is stored as `null`. A field of a collection holds an address or `null`, which the admin sends for an emptied one, and refuses an empty text.",
  },
  {
    places: [TRANSLATED],
    fields: ["slug"],
    ways: ({ name }) => name === "saved as a working copy and applied",
    probes: ["U+0000", "unpaired surrogate"],
    outcome: 'corrected: to "{sample}{sample}"',
    reason: "A working copy is kept without a check of the address, and the characters no text column holds are taken out of it, which the answer says. What is left is an address when the copy is applied. Every other way checks the address as it was sent.",
  },
  {
    places: PLACES,
    fields: ["prose"],
    probes: ["special characters"],
    outcome: String.raw`changed: to "{sample} &amp; \" ' &lt; &gt; \\ / % # ? { } \u00e4 \u00df \u20ac \ud83d\ude00"`,
    reason: "Rich text is HTML. Cleaning it writes `&`, `<` and `>` of its text as entities, which reads the same on the page, and the answer does not mention it.",
  },
];

const probesOf = (fields: readonly InputFieldName[]): string[] => (fields.some((name) => INPUT_FIELDS[name].type === "datetime") ? [...INPUT_PROBES, ...DATE_PROBES] : INPUT_PROBES).map(({ name }) => name);

/** The entries of `causes` for the comparison, one for each probe, with the fields as the survey names them. */
export function knownDifferences(causes: readonly Cause[] = CAUSES): KnownDifference[] {
  return causes.flatMap(({ places, fields, ways = () => true, probes, outcome, reason }) => probes.map((probe) => {
    if (!probesOf(fields).includes(probe)) throw new Error(`no probe is called "${probe}"`);
    const at = WAYS.filter((way) => ways(way) && way.probes?.includes(probe) !== false);
    return { probes: [probe], outcome, reason, fields: at.flatMap((way) => way.places.filter((place) => places.includes(place)).flatMap((place) => fieldsAt(place).filter((name) => fields.includes(name)).map((name) => fieldIdOf(place, name, way)))) };
  }));
}
