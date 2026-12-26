import type { InputOutcome, KnownDifference } from "@michaelthielemann/kestrel-contracts/testing/inputFields";
import { INPUT_PLACES } from "./kinds.ts";

interface FieldCases {
  in?: string;
  fields: string;
  way: string;
  probes: string;
  outcome: InputOutcome;
}
interface FormCases {
  forms: string;
  probes: string;
  outcome: InputOutcome;
}

const list = (names: string): string[] => names.split(", ");
const inFields = (reason: string, ...cases: readonly FieldCases[]): KnownDifference[] => cases.map(({ in: places = INPUT_PLACES.join(", "), fields, way, probes, outcome }) => ({
  fields: list(places).flatMap((place) => list(fields).flatMap((field) => list(way).map((one) => `${place} ${field}, ${one}`))),
  probes: list(probes),
  outcome,
  reason,
}));
const inForms = (reason: string, ...cases: readonly FormCases[]): KnownDifference[] => cases.map(({ forms, probes, outcome }) => ({ fields: list(forms), probes: list(probes), outcome, reason }));

/**
 * Where a request does not hold what was entered into a field, with the outcome and its cause. A case applies to every
 * place of the test site, or to those `in` names. It says what happens today, not that it is right.
 */
export const FIELD_DIFFERENCES: readonly KnownDifference[] = [
  ...inFields("the field takes no character past its limit, so the end of a longer text is lost",
    { fields: "textLimit, linesLimit", way: "typed, pasted", probes: "one over the limit", outcome: `changed on the way in by the browser: to "${"{sample}".repeat(15)}"` },
  ),
  ...inFields("the field has one line, so the browser puts a space in the place of a pasted line break and leaves out the last one",
    { fields: "text, textLimit", way: "pasted", probes: "tab and line break only", outcome: "changed on the way in by the browser: to \"\\t\"" },
    { in: "collection", fields: "rows text", way: "pasted", probes: "tab and line break only", outcome: "changed on the way in by the browser: to \"\\t\"" },
    { fields: "phone, text, textLimit, webLink, mail, link text, pageLink anchor", way: "pasted", probes: "line break, CRLF, CR", outcome: 'changed on the way in by the browser: to "{sample} {sample}"' },
    { fields: "phone, text, textLimit, webLink, mail, link text, pageLink anchor", way: "pasted", probes: "blank lines", outcome: 'changed on the way in by the browser: to "{sample}   {sample}"' },
    { in: "collection", fields: "rows text", way: "pasted", probes: "line break, CRLF, CR", outcome: 'changed on the way in by the browser: to "{sample} {sample}"' },
    { in: "collection", fields: "rows text", way: "pasted", probes: "blank lines", outcome: 'changed on the way in by the browser: to "{sample}   {sample}"' },
  ),
  ...inFields("every line break is sent as LF, whichever characters the clipboard has for it",
    { fields: "lines, linesLimit", way: "pasted", probes: "CRLF, CR", outcome: "changed on the way in by the browser: to \"{sample}\\n{sample}\"" },
  ),
  ...inFields("half of a surrogate pair is no character, and the clipboard of the browser puts U+FFFD in its place",
    { fields: "phone, text, textLimit, lines, linesLimit, webLink, mail, link text, pageLink anchor", way: "pasted", probes: "unpaired surrogate", outcome: "changed on the way in by the browser: to \"{sample}\\ufffd{sample}\"" },
    { in: "collection", fields: "rows text", way: "pasted", probes: "unpaired surrogate", outcome: "changed on the way in by the browser: to \"{sample}\\ufffd{sample}\"" },
    { fields: "prose", way: "pasted", probes: "unpaired surrogate", outcome: "changed: to \"<p>{sample}\\ufffd{sample}</p>\"" },
    { fields: "slug", way: "pasted", probes: "unpaired surrogate", outcome: "changed on the way in by the browser: to \"{sample}\\ufffd{sample}\", then changed: to \"{sample}-{sample}\"" },
    { fields: "prose", way: "pasted as HTML", probes: "unpaired surrogate", outcome: "changed: to \"<p>Text\\ufffda</p>\"" },
  ),
  ...inFields("the form cuts off spaces at both ends of what is written into a link",
    { fields: "mail", way: "typed, pasted", probes: "no-break space only, outer no-break spaces, U+FEFF", outcome: "changed: trimmed" },
    { fields: "phone, webLink, link text, pageLink anchor", way: "typed, pasted", probes: "spaces, no-break space only, outer spaces, outer no-break spaces, U+FEFF", outcome: "changed: trimmed" },
    { fields: "phone, webLink, link text, pageLink anchor", way: "pasted", probes: "tab and line break only", outcome: "changed on the way in by the browser: to \"\\t\", then changed: trimmed" },
  ),
  ...inFields("the browser takes the spaces at both ends off an email address and writes its domain in ASCII",
    { fields: "mail", way: "typed", probes: "spaces, outer spaces", outcome: "changed on the way in by the browser: trimmed" },
    { fields: "mail", way: "pasted", probes: "spaces, tab and line break only, outer spaces", outcome: "changed on the way in by the browser: trimmed" },
    { fields: "mail", way: "typed, pasted", probes: "decomposed character", outcome: 'changed on the way in by the browser: to "a@b.xn--test-ooa"' },
    { fields: "mail", way: "typed, pasted", probes: "umlaut domain", outcome: 'changed on the way in by the browser: to "a@xn--bcher-kva.test"' },
  ),
  ...inFields("the form does not check what is written as an email address",
    { fields: "mail", way: "typed, pasted", probes: "HTML, no at sign", outcome: "unchanged" },
  ),
  ...inFields("the form drops the text of a link that has no address",
    { fields: "phone", way: "chosen", probes: "without an address", outcome: 'changed: to "null"' },
  ),
  ...inFields("spaces alone count as an empty number field, and an empty one is sent as null",
    { fields: "number, decimal, percent", way: "typed, pasted", probes: "spaces", outcome: "changed: trimmed" },
  ),
  ...inFields("the form reads JSON and writes it again: the value stays, its spelling does not, and of a key that stands twice the last one counts",
    { fields: "data", way: "typed, pasted", probes: "same key twice", outcome: "changed: to \"{\\\"a\\\":2}\"" },
    { fields: "data", way: "typed, pasted", probes: "decimal zero", outcome: 'changed: to "1"' },
  ),
  ...inFields("JSON without content counts as an empty field",
    { fields: "data", way: "typed, pasted", probes: "spaces", outcome: "changed: trimmed" },
  ),
  ...inFields("the field reads a time that is written in another way, and shows what it read",
    { fields: "time", way: "typed, pasted", probes: "spaces, outer spaces", outcome: "changed: trimmed" },
    { fields: "time", way: "typed, pasted", probes: "digits only, point instead of colon, one-digit hour", outcome: 'changed: to "{sample}"' },
  ),
  ...inFields("as long as no year is entered, the date field takes 29 February for a day that does not exist and writes the 28th",
    { fields: "day", way: "chosen", probes: "a leap day", outcome: 'changed: to "1835305200000"' },
  ),
  ...inFields("an address has lower-case letters, digits and dashes only, so the field writes any other text that way when it is left, and shows it",
    { fields: "slug", way: "typed, pasted", probes: "outer spaces, outer no-break spaces, U+FEFF", outcome: "changed: trimmed" },
    { fields: "slug", way: "typed, pasted", probes: "HTML", outcome: 'changed: to "b-{sample}-b"' },
    { fields: "slug", way: "typed, pasted", probes: "script", outcome: 'changed: to "{sample}-script-alert-1-script"' },
    { fields: "slug", way: "typed, pasted", probes: "special characters", outcome: 'changed: to "{sample}-ae-ss"' },
    { fields: "slug", way: "typed, pasted", probes: "mixed case", outcome: "changed: lower-cased" },
    { fields: "slug", way: "typed, pasted", probes: "decomposed character", outcome: 'changed: to "{sample}ae"' },
    { fields: "slug", way: "typed", probes: "zero-width space, unpaired surrogate, inner spaces, U+2028", outcome: 'changed: to "{sample}-{sample}"' },
    { fields: "slug", way: "pasted", probes: "tab, U+0007, U+0000, zero-width space, inner spaces, U+000B, U+007F, U+0085, U+2028", outcome: 'changed: to "{sample}-{sample}"' },
    { fields: "slug", way: "pasted", probes: "line break, CRLF, CR", outcome: 'changed on the way in by the browser: to "{sample} {sample}", then changed: to "{sample}-{sample}"' },
    { fields: "slug", way: "pasted", probes: "blank lines", outcome: 'changed on the way in by the browser: to "{sample}   {sample}", then changed: to "{sample}-{sample}"' },
  ),
  ...inFields("an address that shows nothing is none: the field removes white space and says so, and an entry sends null",
    { in: "block, row", fields: "slug", way: "typed, pasted", probes: "spaces, no-break space only", outcome: "corrected: trimmed" },
    { in: "block, row", fields: "slug", way: "pasted", probes: "tab and line break only", outcome: "changed on the way in by the browser: to \"\\t\", then corrected: trimmed" },
    { in: "collection", fields: "slug", way: "typed, pasted", probes: "spaces, no-break space only", outcome: "corrected: to null" },
    { in: "collection", fields: "slug", way: "pasted", probes: "tab and line break only", outcome: "changed on the way in by the browser: to \"\\t\", then corrected: to null" },
    { in: "collection", fields: "slug", way: "typed, pasted", probes: "empty", outcome: "changed: to null" },
    { in: "collection", fields: "slug", way: "typed and deleted", probes: "missing", outcome: "changed: to null" },
  ),
  ...inFields("a text that is typed and deleted in an entry goes back to the null the entry held, while a block and its rows send an empty text",
    { in: "collection", fields: "text, textLimit, lines, linesLimit, prose", way: "typed, pasted", probes: "empty", outcome: "changed: to null" },
  ),
  ...inFields("a text that was deleted is sent as an empty text, also where the field held no value before",
    { in: "block, row", fields: "text, textLimit, lines, linesLimit, prose, slug", way: "typed and deleted", probes: "null, missing, filled", outcome: 'changed: to ""' },
    { in: "collection", fields: "text, textLimit, lines, linesLimit, prose", way: "typed and deleted", probes: "filled", outcome: 'changed: to ""' },
  ),
  ...inFields("a field that held no value is sent as null once something was typed and deleted",
    { in: "block, row", fields: "phone, number, decimal, percent, time, webLink, mail, data", way: "typed and deleted", probes: "missing", outcome: "changed: to null" },
  ),
  ...inFields("a row sends its values without the checks a block and an entry make",
    { in: "row", fields: "percent", way: "typed, pasted", probes: "decimal comma, decimal point, thousands separator, exponent, minus sign, over 100", outcome: "unchanged" },
    { in: "row", fields: "number", way: "typed, pasted", probes: "decimal comma, decimal point, thousands separator", outcome: "unchanged" },
    { in: "row", fields: "webLink", way: "typed, pasted", probes: "HTML, no scheme", outcome: "unchanged" },
  ),
  ...inFields("HTML draws a run of spaces as one and none at the ends of a line, so this is the text as it was seen where it was copied",
    { fields: "prose", way: "pasted as HTML", probes: "spaces", outcome: 'changed: to "<p>Text a</p>"' },
  ),
  ...inFields("HTML knows no U+0000, so the browser leaves it out when it reads the clipboard",
    { fields: "prose", way: "pasted as HTML", probes: "U+0000", outcome: 'changed: to "<p>Texta</p>"' },
  ),
  ...inFields("the editor has no colour, no alignment, no ids and no links that run a script, and comments, scripts and style sheets are no content",
    { fields: "prose", way: "pasted as HTML", probes: "colour, centred paragraph, script link, script element, style element, comment", outcome: 'changed: to "{sample}"' },
    { fields: "prose", way: "pasted as HTML", probes: "heading with an id", outcome: 'changed: to "<h2>Text</h2>"' },
  ),
  ...inFields("a pasted line that starts with a number and a point becomes a list",
    { fields: "prose", way: "pasted", probes: "numbered list sign", outcome: 'changed: to "<ol><li><p>{sample}</p></li></ol>"' },
  ),
  ...inFields("a pasted web address becomes a link",
    { fields: "prose", way: "pasted", probes: "web address", outcome: "changed: to \"<p><a href=\\\"https://a.test/x\\\">https://a.test/x</a> a</p>\"" },
  ),
];

/** The same for the forms with a text of their own. */
export const FORM_DIFFERENCES: readonly KnownDifference[] = [
  ...inForms("the field has one line, so the browser puts a space in the place of a pasted line break and leaves out the last one",
    { forms: "alias of a block", probes: "line break, CRLF, CR", outcome: 'changed: to "{sample} {sample}"' },
    { forms: "alias of a block", probes: "blank lines", outcome: 'changed: to "{sample}   {sample}"' },
    { forms: "meta title", probes: "tab and line break only", outcome: "changed on the way in by the browser: to \"\\t\"" },
    { forms: "meta title, name of a version, name of a new user, new name of a user, name of a file, title of a file, tool of a file, model of a file", probes: "line break, CRLF, CR", outcome: 'changed on the way in by the browser: to "{sample} {sample}"' },
    { forms: "meta title, name of a version, name of a new user, new name of a user, name of a file, title of a file, tool of a file, model of a file", probes: "blank lines", outcome: 'changed on the way in by the browser: to "{sample}   {sample}"' },
  ),
  ...inForms("every line break is sent as LF, whichever characters the clipboard has for it",
    { forms: "meta description, alternative text of a file, description of a file, comment on a step", probes: "CRLF, CR", outcome: "changed on the way in by the browser: to \"{sample}\\n{sample}\"" },
  ),
  ...inForms("the form cuts off spaces at both ends of the text",
    { forms: "alias of a block, alternative text of a file, description of a file, comment on a step", probes: "spaces, tab and line break only, no-break space only, outer spaces, outer no-break spaces, U+FEFF", outcome: "changed: trimmed" },
    { forms: "name of a version, title of a file, tool of a file, model of a file", probes: "spaces, no-break space only, outer spaces, outer no-break spaces, U+FEFF", outcome: "changed: trimmed" },
    { forms: "name of a new user, new name of a user, new folder, new name of a folder, name of a file", probes: "outer spaces, outer no-break spaces, U+FEFF", outcome: "changed: trimmed" },
  ),
  ...inForms("the browser leaves out the last pasted line break of a field with one line, and the form cuts off the spaces that are left",
    { forms: "name of a version, title of a file, tool of a file, model of a file", probes: "tab and line break only", outcome: "changed on the way in by the browser: to \"\\t\", then changed: trimmed" },
  ),
];
