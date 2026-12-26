import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { isBinaryResult } from "@michaelthielemann/kestrel";
import { PERSISTENCE } from "@michaelthielemann/kestrel-contracts/persistence2";
import { contentEntrySchema, FORMAT, FORMAT_VERSION, type CollectionManifest, type ContentEntry } from "@michaelthielemann/kestrel-transfer-default/format";
import { revisionPipelineNames } from "../../../pipelines/features/revisions";
import { trashPipelineNames } from "../../../pipelines/features/trash";
import { BLOCK, ENTRY, isJson, Refusal, ROW, SETTINGS, SINGLE, TRANSLATED, valuesAt, wordOf, type Json, type Place, type Site, type Stored, type Values } from "./site";

/** What became of the values of one entry: refused, or held as `values`, with the fields whose value an answer said it had corrected. */
export type Held = { refused: string } | { failed: string } | { values: Values; corrected: readonly string[] };

/** One way values get into the content. */
export interface Way {
  name: string;
  /** Whether the way judges a new value, or carries one that creating an entry took. */
  takes: "new" | "stored";
  places: readonly Place[];
  /** The probes the way gets, where it is too slow for all of them. */
  probes?: readonly string[];
  /** Sends each of `entries` as the fields at `place` of an entry of its own, and answers what each holds afterwards, in the same order. */
  run: (site: Site, place: Place, entries: readonly Values[]) => Promise<Held[]>;
}

/** The names of `values` that the answers of a write call corrected. */
function correctedIn(place: Place, values: Values, answers: readonly Json[]): string[] {
  const paths = answers.flatMap((answer) => {
    const told = answer._corrected;
    if (!isJson(told)) return [];
    const { corrections, total } = told;
    if (!Array.isArray(corrections) || corrections.length !== total) throw new Error("the answer names only a part of what it corrected");
    return corrections.map((correction: unknown) => (isJson(correction) ? String(correction.path) : ""));
  });
  return Object.keys(values).filter((name) => {
    const own = `/${[...place.path, name].join("/")}`;
    return paths.some((path) => path === own || path.startsWith(`${own}/`));
  });
}

/** What the entry `id` holds after `answers`, the results of the writes on it. The last one must say the same as the later read. */
async function heldAt(site: Site, place: Place, id: string, answers: readonly Json[], locale = "de"): Promise<Held> {
  const values = valuesAt(place, await site.read(place, id, locale));
  if (values === undefined) throw new Error(`the entry no longer has the ${place.name}`);
  const last = answers.at(-1);
  const told = last !== undefined && "id" in last ? valuesAt(place, last) : undefined;
  if (told !== undefined && !isDeepStrictEqual(told, values)) throw new Error("the answer of the write differs from what is read afterwards");
  return { values, corrected: correctedIn(place, values, answers) };
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

async function settled(one: () => Promise<Held>): Promise<Held> {
  try {
    return await one();
  } catch (error) {
    return error instanceof Refusal ? { refused: error.message } : { failed: messageOf(error) };
  }
}

const oneByOne = (one: (site: Site, place: Place, values: Values) => Promise<Held>): Way["run"] => async (site, place, entries) => {
  const held: Held[] = [];
  for (const values of entries) held.push(await settled(() => one(site, place, values)));
  return held;
};

/** Lets `one` write each of `entries` into an entry that holds nothing. One that refused a value still holds nothing and is used again. */
const intoEmpty = (one: (site: Site, place: Place, id: string, values: Values) => Promise<Held>): Way["run"] => async (site, place, entries) => {
  const held: Held[] = [];
  let empty: string | undefined;
  for (const values of entries) {
    const id: string = empty ?? (await site.created(place, {})).id;
    const answer = await settled(() => one(site, place, id, values));
    empty = "refused" in answer ? id : undefined;
    held.push(answer);
  }
  return held;
};

/** Creates an entry for each of `entries`, lets `carry` move them all at once, and reads what each holds then. */
const together = (carry: (site: Site, place: Place, made: readonly Stored[]) => Promise<void>, prepare: (site: Site, place: Place, values: Values) => Promise<Stored> = (site, place, values) => site.created(place, values), locale = "de"): Way["run"] => async (site, place, entries) => {
  const made: (Stored | Held)[] = [];
  for (const values of entries) {
    let stored: Stored | undefined;
    const refused = await settled(async () => {
      stored = await prepare(site, place, values);
      return { values, corrected: [] };
    });
    made.push(stored ?? refused);
  }
  const isStored = (entry: Stored | Held): entry is Stored => "id" in entry;
  await carry(site, place, made.filter(isStored));
  const held: Held[] = [];
  for (const entry of made) held.push(isStored(entry) ? await settled(async () => {
    const after = await heldAt(site, place, entry.id, [], locale);
    return "values" in after ? { ...after, corrected: correctedIn(place, after.values, [entry]) } : after;
  }) : entry);
  return held;
};

/** How long a job may take, so that a busy machine does not fail the run. */
const PATIENCE = 240_000;

async function until<T>(read: () => Promise<T>, done: (value: T) => boolean, what: string): Promise<T> {
  const deadline = Date.now() + PATIENCE;
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() > deadline) throw new Error(`${what} did not end in time: ${JSON.stringify(value).slice(0, 300)}`);
    await new Promise((next) => setTimeout(next, 5));
  }
}

interface BulkJob {
  id: string;
  state: string;
  failed: number;
  failures: { items: { id: string; code: string }[] };
}
type Selection = { kind: "entries"; entries: readonly { id: string; updatedAt: number }[] } | { kind: "job"; job: string };

async function bulk(site: Site, pipeline: string, selection: Selection, query?: Record<string, string>): Promise<string> {
  const { id } = await site.run<BulkJob>(pipeline, { body: { requestKey: randomUUID(), selection, ...(query === undefined ? {} : { query }) } });
  const job = await until(() => site.run<BulkJob>("readBulkJob", { params: { id } }), ({ state }) => state !== "running", pipeline);
  if (job.state !== "finished" || job.failed > 0) throw new Error(`${pipeline} ended as ${job.state}, ${job.failed} failed: ${job.failures.items.map(({ code }) => code).join(", ")}`);
  return id;
}

const chosen = async (site: Site, place: Place, made: readonly Stored[]): Promise<Selection> => {
  const entries: { id: string; updatedAt: number }[] = [];
  for (const { id } of made) entries.push({ id, updatedAt: (await site.read(place, id)).updatedAt });
  return { kind: "entries", entries };
};

interface TransferJob {
  id: string;
  phase: string;
  failure?: { reason?: string; message?: string } | null;
}

const advanced = (site: Site, pipeline: string, id: string, phase: string): Promise<TransferJob> => until(async () => {
  await site.kestrel.run("advanceTransfers", { trigger: { kind: "cron", name: "advanceTransfers" } });
  const job = await site.run<TransferJob>(pipeline, { params: { id } });
  if (job.phase === "failed") throw new Error(`the transfer failed: ${job.failure?.message ?? ""}`);
  return job;
}, (job) => job.phase === phase, pipeline);

/** Uploads `file` as a new job, and answers its id once the server has read it. */
async function staged(site: Site, file: Uint8Array): Promise<string> {
  const { id } = await site.run<TransferJob>("createTransferUpload", { body: { size: file.length, sha256: createHash("sha256").update(file).digest("hex") } });
  await site.run("uploadTransferPart", { params: { id }, payload: { part: "0" }, body: { part: "0" }, files: [{ field: "file", filename: "content", contentType: "application/octet-stream", data: file }] });
  await site.run("stageTransfer", { params: { id } });
  return id;
}

interface ReportLine {
  sourceId: string | null;
  locale: string | null;
  check: string;
  outcome: string | null;
  reason?: string | null;
  failure?: { message?: string } | null;
  notes: { reason: string; path?: string }[];
}

async function reportOf(site: Site, id: string): Promise<ReportLine[]> {
  const lines: ReportLine[] = [];
  for (;;) {
    const { items, total } = await site.run<{ items: ReportLine[]; total: number }>("readTransferReport", { params: { id }, query: { limit: "100", offset: String(lines.length) } });
    lines.push(...items);
    if (lines.length >= total || items.length === 0) return lines;
  }
}

/** What an import says about one entry: why it refused it, or the answer of the write as a save gives it. */
type Written = { refused: string } | { answer: Json };

/** Checks and imports `file` over what is there, and answers what became of the entry of each source id in `locale`. A check that says otherwise than the import is an error. */
async function imported(site: Site, file: Uint8Array, locale = "de"): Promise<Map<string | null, Written>> {
  const id = await staged(site, file);
  await site.run("checkTransferJob", { params: { id }, body: { mode: "migration" } });
  await advanced(site, "readTransferJob", id, "checked");
  await site.run("confirmTransferJob", { params: { id }, body: { conflictMode: "overwrite", includeBroken: true } });
  await advanced(site, "readTransferJob", id, "finished");
  const entries = new Map<string | null, Written>();
  for (const { sourceId, check, outcome, reason, failure, notes } of (await reportOf(site, id)).filter((line) => line.locale === null || line.locale === locale)) {
    const written = ["created", "updated", "unchanged"].includes(outcome ?? "");
    const leftOut = reason === "undeclared-in-file";
    if (!leftOut && (check === "invalid") === written) throw new Error(`the check says ${check}, the import ${outcome ?? "nothing"}: ${failure?.message ?? reason ?? ""}`);
    if (notes.some((note) => note.reason === "corrected-more")) throw new Error("the report names only a part of what the import corrected");
    const corrections = notes.filter((note) => note.reason === "corrected");
    entries.set(sourceId, check === "invalid" || leftOut ? { refused: failure?.message ?? reason ?? "" } : { answer: { _corrected: { corrections, total: corrections.length } } });
  }
  return entries;
}

/** The answer of the import of `file`, which holds one entry, or a refusal. */
async function importedWhole(site: Site, file: Uint8Array): Promise<Map<string | null, Json>> {
  const answers = new Map<string | null, Json>();
  for (const [id, written] of await imported(site, file)) {
    if ("refused" in written) throw new Refusal(written.refused);
    answers.set(id, written.answer);
  }
  return answers;
}

async function exported(site: Site, { collection }: Place): Promise<Uint8Array> {
  const { id } = await site.run<TransferJob>("startTransferExport", { body: { content: [collection], locales: ["de"] } });
  await advanced(site, "readTransferExport", id, "finished");
  const part: unknown = await site.run("downloadTransferExport", { params: { id }, payload: { part: 0 }, query: { part: "0" } });
  if (!isBinaryResult(part)) throw new Error("the export is no file");
  return part.data;
}

/** `entries` as a transfer file in its JSON shape. */
function fileOf(place: Place, manifest: CollectionManifest, entries: readonly ContentEntry[]): Uint8Array {
  const { collection } = place;
  return new TextEncoder().encode(JSON.stringify({
    manifest: { format: FORMAT, formatVersion: FORMAT_VERSION, kestrelVersion: "0.0.0", createdAt: "2026-01-01T00:00:00.000Z", areas: { content: { [collection]: { ...manifest, count: entries.length } } } },
    content: { [collection]: entries },
  }));
}

/**
 * Sends each of `entries` in a transfer file, as the only language of an entry or as its second one: those of a collection
 * in one file, and an entry the format has no form for in a file of its own, since a server refuses the whole file for it.
 */
const inFiles = (idOf: (site: Site, place: Place) => Promise<string | undefined>, locale = "de"): Way["run"] => async (site, place, entries) => {
  const manifest = site.manifestOf(place, [...new Set(["de", locale])]);
  const schema = contentEntrySchema(manifest);
  const taken = async (sent: readonly ContentEntry[]): Promise<Held[]> => {
    if (manifest.kind === "single") await site.empty(place, "");
    const entries = await imported(site, fileOf(place, manifest, sent), locale);
    const held: Held[] = [];
    for (const { id } of sent) {
      const written = entries.get(id ?? null);
      if (written === undefined) held.push({ failed: "the import says nothing about the entry" });
      else held.push("refused" in written ? written : await settled(() => heldAt(site, place, id ?? "", [written.answer], locale)));
    }
    return held;
  };
  const sent: ContentEntry[] = [];
  for (const values of entries) {
    const id = await idOf(site, place);
    sent.push({ ...(id === undefined ? {} : { id }), locales: { ...(locale === "de" ? {} : { de: site.content(place, {}) }), [locale]: site.content(place, values) } });
  }
  const inOne = manifest.kind === "multi" ? sent.filter((entry) => schema.safeParse(entry).success) : [];
  const first = inOne.length === 0 ? [] : await taken(inOne);
  const held = new Map(inOne.map((entry, index) => [entry, first[index]]));
  const answers: Held[] = [];
  for (const entry of sent) answers.push(held.get(entry) ?? await settled(async () => (await taken([entry]))[0] ?? { failed: "the import says nothing about the entry" }));
  return answers;
};

const inTrash = async (site: Site, place: Place, id: string, kind: string): Promise<string> => {
  const { items } = await site.run<{ items: { id: string; documentId: string; kind: string }[] }>(trashPipelineNames(place.collection).list);
  const entry = items.find((item) => item.documentId === id && item.kind === kind);
  if (entry === undefined) throw new Error("the deleted entry is not in the trash");
  return entry.id;
};

const deletedAndRestored = async (site: Site, place: Place, made: readonly Stored[]): Promise<void> => {
  const job = await bulk(site, `startBulk${wordOf(place)}Delete`, await chosen(site, place, made));
  await bulk(site, `startBulk${wordOf(place)}Restore`, { kind: "job", job });
};

const MULTI = [BLOCK, ROW, ENTRY, TRANSLATED];
/** The places whose collection has languages and a workflow. */
const FULL = [BLOCK, ROW, TRANSLATED];
/** The places whose collection has one entry only. A transfer file holds one of them, so each value needs a file of its own. */
const ONLY = [SINGLE, SETTINGS];
const FEW = ["missing", "null", "empty", "HTML", "U+0000", "one over the limit", "number", "object", "ISO date"];

export const CREATE: Way = {
  name: "created",
  takes: "new",
  places: MULTI,
  run: oneByOne(async (site, place, values) => {
    const made = await site.created(place, values);
    return heldAt(site, place, made.id, [made]);
  }),
};

export const WAYS: readonly Way[] = [
  CREATE,
  {
    name: "updated",
    takes: "new",
    places: MULTI,
    run: intoEmpty(async (site, place, id, values) => heldAt(site, place, id, [await site.update(place, id, site.content(place, values))])),
  },
  {
    name: "translated",
    takes: "new",
    places: FULL,
    run: intoEmpty(async (site, place, id, values) => heldAt(site, place, id, [await site.update(place, id, site.content(place, values), "en")], "en")),
  },
  {
    name: "saved as a working copy and applied",
    takes: "new",
    places: FULL,
    run: oneByOne(async (site, place, values) => {
      const { id } = await site.created(place, {});
      const saved = await site.run(`save${wordOf(place)}WorkingCopy`, { params: { id }, query: await site.expecting(place, id), body: { locale: "de", ...site.content(place, values) } });
      const applied = await site.run(`apply${wordOf(place)}WorkingCopy`, { params: { id }, query: { expectedUpdatedAt: String(saved.updatedAt) }, body: {} });
      return heldAt(site, place, id, [saved, applied]);
    }),
  },
  {
    name: "set",
    takes: "new",
    places: ONLY,
    run: oneByOne(async (site, place, values) => heldAt(site, place, "", [await site.set(place, values)])),
  },
  { name: "imported as new", takes: "new", places: [BLOCK, ENTRY, TRANSLATED], run: inFiles(() => Promise.resolve(randomUUID())) },
  { name: "imported as a translation", takes: "new", places: FULL, run: inFiles(() => Promise.resolve(randomUUID()), "en") },
  { name: "imported over an entry", takes: "new", places: [ROW, ENTRY], run: inFiles(async (site, place) => (await site.created(place, {})).id) },
  { name: "imported over the single entry", takes: "new", places: ONLY, probes: FEW, run: inFiles(() => Promise.resolve(undefined)) },
  {
    name: "restored from a version",
    takes: "stored",
    places: MULTI,
    run: oneByOne(async (site, place, values) => {
      const made = await site.created(place, values);
      const { id } = made;
      const { items } = await site.run<{ items: { id: string }[] }>(revisionPipelineNames(place.collection).revisions, { params: { id } });
      await site.empty(place, id);
      const restored = await site.run(`restore${wordOf(place)}Revision`, { params: { id, revisionId: items[0]?.id ?? "" }, query: await site.expecting(place, id), body: {} });
      return heldAt(site, place, id, [made, restored]);
    }),
  },
  {
    name: "restored from the trash",
    takes: "stored",
    places: MULTI,
    run: oneByOne(async (site, place, values) => {
      const made = await site.created(place, values);
      const { id } = made;
      await site.run(`delete${wordOf(place)}`, { params: { id }, query: await site.expecting(place, id) });
      const restored = await site.run(`restore${wordOf(place)}FromTrash`, { params: { entry: await inTrash(site, place, id, "document") }, body: {} });
      return heldAt(site, place, id, [made, restored]);
    }),
  },
  {
    name: "translation restored from the trash",
    takes: "stored",
    places: FULL,
    run: oneByOne(async (site, place, values) => {
      const { id } = await site.created(place, {});
      const translated = await site.update(place, id, site.content(place, values), "en");
      await site.run(`delete${wordOf(place)}Translation`, { params: { id, locale: "en" }, query: { ...(await site.expecting(place, id)), locale: "en" } });
      const restored = await site.run(`restore${wordOf(place)}TranslationFromTrash`, { params: { entry: await inTrash(site, place, id, "translation") }, query: await site.expecting(place, id), body: {} });
      return heldAt(site, place, id, [translated, restored], "en");
    }),
  },
  {
    name: "translation restored from the trash in a bulk job",
    takes: "stored",
    places: FULL,
    run: together(deletedAndRestored, async (site, place, values) => {
      const { id } = await site.created(place, {});
      return site.update(place, id, site.content(place, values), "en");
    }, "en"),
  },
  {
    name: "restored from the trash in a bulk job",
    takes: "stored",
    places: MULTI,
    run: together(deletedAndRestored),
  },
  {
    name: "moved through the workflow",
    takes: "stored",
    places: FULL,
    run: oneByOne(async (site, place, values) => {
      const made = await site.created(place, values);
      const { id } = made;
      for (const transition of ["Finish", "Reopen", "Publish", "Unpublish"]) await site.run(`transition${wordOf(place)}${transition}`, { params: { id }, query: await site.expecting(place, id), body: {} });
      return heldAt(site, place, id, [made]);
    }),
  },
  {
    name: "moved through the workflow in a bulk job",
    takes: "stored",
    places: FULL,
    run: together(async (site, place, made) => {
      for (const transition of ["Finish", "Reopen", "Publish", "Unpublish"]) await bulk(site, `startBulk${wordOf(place)}Transition${transition}`, await chosen(site, place, made));
    }),
  },
  {
    name: "published at a set time",
    takes: "stored",
    places: FULL,
    run: together(async (site, place, made) => {
      for (const { id } of made) {
        await site.run(`scheduleTransition${wordOf(place)}Publish`, { params: { id }, body: { at: Date.now() + 60_000 } });
        await site.kestrel.contracts.get(PERSISTENCE).updateMany("workflow_schedules", { documentId: id }, { at: Date.now() - 1000 });
      }
      await site.kestrel.run("emitDueTransitions", { trigger: { kind: "cron", name: "* * * * *" } });
      for (const { id } of made) await until(() => site.read(place, id), ({ status }) => status === "published", "a planned transition");
    }),
  },
  {
    name: "exported and imported again",
    takes: "stored",
    places: MULTI,
    run: together(async (site, place, made) => {
      const file = await exported(site, place);
      for (const { id } of made) await site.empty(place, id);
      await importedWhole(site, file);
    }),
  },
  {
    name: "single entry exported and imported again",
    takes: "stored",
    places: ONLY,
    probes: FEW,
    run: oneByOne(async (site, place, values) => {
      const written = await site.set(place, values);
      const file = await exported(site, place);
      await site.empty(place, "");
      return heldAt(site, place, "", [written, ...(await importedWhole(site, file)).values()]);
    }),
  },
];
