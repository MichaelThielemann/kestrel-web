import { DATE_PROBES, INPUT_PROBES, MISSING, probeInputField, type InputAnswer, type InputField, type InputObservation, type InputProbe } from "@michaelthielemann/kestrel-contracts/testing/inputFields";
import { INPUT_FIELDS, keysOf, type InputFieldName } from "../../../../../e2e/inputs/kinds";
import { BLOCK, ROW, type Place, type Site, type Values } from "./site";
import type { Held, Way } from "./ways";

const MOMENT = Date.parse("2026-11-24T09:30:00+01:00");
const DAY = Date.parse("2026-11-24T00:00:00+01:00");
const URL = "https://a.test/";
/** The characters the test site declares for the two fields that have a limit. */
const LIMIT = 60;

/** A value each field takes. The address is another one in every way, because a collection has each only once. */
const samplesOf = ({ target }: Site, address: string): Record<InputFieldName, unknown> => ({
  text: "Text",
  textLimit: "Text",
  lines: "Text",
  linesLimit: "Text",
  prose: "<p>Text</p>",
  slug: address,
  number: 7,
  decimal: 7.25,
  percent: 50,
  active: true,
  moment: MOMENT,
  day: DAY,
  zone: "Europe/Lisbon",
  time: "09:30",
  period: { from: MOMENT, to: null },
  days: { from: DAY, to: null },
  hours: { from: "09:00", to: null },
  tone: "loud",
  toneButtons: "loud",
  tones: ["calm"],
  tonesInOrder: ["calm"],
  link: { type: "external", url: URL },
  webLink: { type: "external", url: URL },
  pageLink: { type: "internal", collection: "pages", id: target.page },
  mail: { type: "email", email: "a@b.test" },
  phone: { type: "tel", tel: "030" },
  picture: target.picture,
  pictures: [target.picture],
  page: target.page,
  pages: [target.page],
  data: { a: 1 },
  rows: [{ text: "Text" }],
});

/** The fields `place` declares: a relation of a collection holds one entry, and a row holds no rows. */
export const fieldsAt = (place: Place): InputFieldName[] => keysOf(INPUT_FIELDS).filter((name) => (name !== "pages" || place === BLOCK || place === ROW) && (name !== "rows" || place !== ROW));

/** What the comparison calls the field `name` at `place` that `way` fills. */
export const fieldIdOf = (place: Place, name: InputFieldName, way: Way): string => `${place.name} ${name}, ${way.name}`;

const probesOf = (name: InputFieldName): readonly InputProbe[] => (INPUT_FIELDS[name].type === "datetime" ? [...INPUT_PROBES, ...DATE_PROBES] : INPUT_PROBES);

/** One value on its way to one field. `probe` is empty for the sample. */
interface Sent {
  name: InputFieldName;
  probe: string;
  value: unknown;
}

const valuesOf = (sent: readonly Sent[]): Values => Object.fromEntries(sent.flatMap(({ name, value }) => (value === MISSING ? [] : [[name, value]])));

function answerFor(name: InputFieldName, held: Held | undefined): InputAnswer {
  if (held === undefined) return { notJudged: "no entry can hold it" };
  if ("failed" in held) throw new Error(held.failed);
  if ("refused" in held) return { refused: true };
  return { value: name in held.values ? held.values[name] : MISSING, corrected: held.corrected.includes(name) };
}

/** Sends the values of the input test through ways into the content, and gathers what became of each. */
export class Survey {
  readonly observations: InputObservation[] = [];
  readonly errors: string[] = [];
  private readonly fields: readonly InputFieldName[] | undefined;
  private readonly taken = new Map<string, Set<string>>();
  private ways = 0;

  /** `fields` limits the survey to a few of them. */
  constructor(fields?: readonly InputFieldName[]) {
    this.fields = fields;
  }

  /**
   * Sends every value to every field at `place` through `way`. The first way observed at a place gets each in an entry of
   * its own. The later ones get what that one took with one value of every field in an entry, and what it refused alone; one
   * that carries stored values does not get the latter.
   */
  async observe(site: Site, way: Way, place: Place): Promise<void> {
    this.ways += 1;
    const samples = samplesOf(site, `text-${this.ways}`);
    const names = fieldsAt(place).filter((name) => this.fields?.includes(name) !== false);
    const fieldOf = (name: InputFieldName): InputField => ({
      id: fieldIdOf(place, name, way),
      source: way.name,
      kind: name,
      required: false,
      sample: samples[name],
      ...(name === "textLimit" || name === "linesLimit" ? { maxLength: LIMIT } : {}),
    });
    const probes = (name: InputFieldName) => probesOf(name).filter((probe) => way.probes?.includes(probe.name) !== false);
    const sentTo = (name: InputFieldName): Sent[] => [
      { name, probe: "", value: samples[name] },
      ...probes(name).flatMap((probe) => {
        const built = probe.build(fieldOf(name));
        return "value" in built ? [{ name, probe: probe.name, value: built.value }] : [];
      }),
    ];
    const known = this.taken.get(place.name);
    if (known === undefined && way.takes === "stored") throw new Error(`nothing has shown yet which values a ${place.name} takes`);
    const isTaken = ({ name, probe }: Sent): boolean => known?.has(`${name} ${probe}`) === true;
    const every = names.map(sentTo);
    const all = way.takes === "new" ? every : every.map((sent) => sent.filter(isTaken));
    const held = new Map([
      ...await packed(site, way, place, all.map((sent) => sent.filter(isTaken))),
      ...await alone(site, way, place, all.flat().filter((sent) => !isTaken(sent))),
    ]);
    if (known === undefined) this.taken.set(place.name, new Set(all.flat().filter((sent) => "values" in (held.get(sent) ?? {})).map(({ name, probe }) => `${name} ${probe}`)));
    for (const [index, name] of names.entries()) {
      const answers = new Map(all[index]?.map((sent) => [sent.probe, held.get(sent)]));
      const asked = ["", ...sentTo(name).slice(1).map(({ probe }) => probe)].values();
      this.observations.push(...await probeInputField(fieldOf(name), () => answerFor(name, answers.get(asked.next().value ?? "")), { probes: probes(name), onError: ({ message }) => { this.errors.push(message); } }));
    }
  }
}

async function alone(site: Site, way: Way, place: Place, sent: readonly Sent[]): Promise<Map<Sent, Held>> {
  if (sent.length === 0) return new Map();
  const held = await way.run(site, place, sent.map((one) => valuesOf([one])));
  if (held.length !== sent.length) throw new Error(`${way.name}: ${held.length} answers for ${sent.length} entries`);
  return new Map(sent.flatMap((one, index) => {
    const answer = held[index];
    return answer === undefined ? [] : [[one, answer]];
  }));
}

/** Puts the first value of every field into one entry, the second into another and so on. The values of an entry that does not come through go again one by one, to see which of them it is. */
async function packed(site: Site, way: Way, place: Place, perField: readonly (readonly Sent[])[]): Promise<Map<Sent, Held>> {
  const packs = Array.from({ length: Math.max(0, ...perField.map(({ length }) => length)) }, (_, index) => perField.flatMap((sent) => sent[index] ?? []));
  if (packs.length === 0) return new Map();
  const answers = await way.run(site, place, packs.map(valuesOf));
  const held = new Map<Sent, Held>();
  const again: Sent[] = [];
  for (const [index, pack] of packs.entries()) {
    const answer = answers[index];
    if (answer !== undefined && "values" in answer) for (const sent of pack) held.set(sent, answer);
    else again.push(...pack);
  }
  return again.length === 0 ? held : new Map([...held, ...await alone(site, way, place, again)]);
}
