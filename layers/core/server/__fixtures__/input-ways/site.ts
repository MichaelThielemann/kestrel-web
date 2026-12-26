import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { effectiveModuleConfig, silentLogger, type Kestrel } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import type { CollectionManifest } from "@michaelthielemann/kestrel-transfer-default/format";
import { INPUT_FIELDS } from "../../../../../e2e/inputs/kinds";
import { blankPng } from "../../../../../e2e/support/png";
import playgroundUi from "../../../../../playground/shared/collections-ui";
import { inputsType, inputsUi } from "../../../../../playground/shared/inputs";
import { contentTypes } from "../../../../../playground/shared/model";
import { blockSchema } from "../../../block-schema";
import { extractBlockDef } from "../../../modules/blocks/extract-block";
import { collectionNames } from "../../../pipelines/collections";
import type { ContentModelType } from "#kestrel/pipelines";
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from "../boot-preset";

export type Json = Record<string, unknown>;
/** The fields of a block, a row or an entry by name. A field without a value has no member. */
export type Values = Readonly<Json>;

/** Where a field stands: in which collection, and the way from an entry to the fields. */
export interface Place {
  name: string;
  collection: "pages" | "inputs" | "notes" | "facts" | "settings";
  path: readonly (string | number)[];
  /** The part of an entry that holds `values`. */
  holding: (values: Values) => Json;
}

const BLOCK_FILE = "e2e/fixtures/layer/app/blocks/Inputs.vue";
const inBlock = (props: Json): Json => ({ body: [{ id: "b1", type: "inputs", props }] });

export const BLOCK: Place = { name: "block", collection: "pages", path: ["body", 0, "props"], holding: (values) => inBlock({ ...values }) };
export const ROW: Place = { name: "row", collection: "pages", path: ["body", 0, "props", "rows", 0], holding: (values) => inBlock({ rows: [{ ...values }] }) };
export const ENTRY: Place = { name: "entry", collection: "inputs", path: [], holding: (values) => ({ ...values }) };
export const TRANSLATED: Place = { name: "translated entry", collection: "notes", path: [], holding: (values) => ({ ...values }) };
export const SINGLE: Place = { name: "single entry", collection: "facts", path: [], holding: (values) => ({ ...values }) };
export const SETTINGS: Place = { name: "settings", collection: "settings", path: [], holding: (values) => ({ ...values }) };
export const PLACES = [BLOCK, ROW, ENTRY, TRANSLATED, SINGLE, SETTINGS];

const notes: ContentModelType = {
  kind: "multi",
  fields: {
    name: { type: "text", required: true, localized: true },
    status: { type: "enum", options: ["draft", "finished", "published"], required: true, localized: true },
    ...Object.fromEntries(Object.entries(inputsType.fields).map(([name, field]) => [name, { ...field, localized: true }])),
  },
};
const facts: ContentModelType = { kind: "single", fields: inputsType.fields };
const settings: ContentModelType = { ...contentTypes.settings, fields: { ...contentTypes.settings.fields, ...inputsType.fields } };

/** What an entry needs besides the fields under test to be taken. */
const REQUIRED: Record<Place["collection"], (slug: string) => Json> = {
  pages: (slug) => ({ title: "Seite", slug, status: "draft" }),
  notes: () => ({ name: "Notiz", status: "draft" }),
  inputs: () => ({}),
  facts: () => ({}),
  settings: () => ({ title: "Website", mounts: {} }),
};

export const isJson = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

/** The fields of the test at `place` of `entry`, or `undefined` where the entry does not have that place. */
export function valuesAt({ path }: Place, entry: unknown): Values | undefined {
  let held = entry;
  for (const key of path) held = typeof held === "object" && held !== null ? Reflect.get(held, key) : undefined;
  return isJson(held) ? Object.fromEntries(Object.entries(held).filter(([name]) => name in INPUT_FIELDS)) : undefined;
}

/** A run that took nothing, with the answer it gave. Any other failure is an ordinary error. */
export class Refusal extends Error {}

type RunInput = NonNullable<Parameters<BootedPreset["call"]>[2]>;

const REFUSED = [400, 422];
/** Module settings with which a job goes on at once and a busy machine does not fail a write. */
const PATIENT: Readonly<Record<string, Json>> = {
  "@michaelthielemann/kestrel-events-queue": { pollMs: 10 },
  "@michaelthielemann/kestrel-persistence-sqlite": { scopeTimeoutMs: 60_000 },
};
/** The pipelines the admin reads the entry of a collection with, where the collection has only one. */
const READ_OF_ONE: ReadonlyMap<string, string> = new Map([["facts", "getFacts"], ["settings", "getAnySettings"]]);

/** A server with every field of the input test in a block, a row and collections of each kind. */
export class Site {
  /** A page and a picture that are there, for the fields that name one. */
  target = { page: "", picture: "" };
  readonly kestrel: Kestrel;
  private readonly preset: BootedPreset;
  private headers: Record<string, string> = {};
  private signedInAt = 0;
  private slugs = 0;

  private constructor(preset: BootedPreset) {
    this.preset = preset;
    this.kestrel = preset.kestrel;
  }

  static async start(dir: string, options: Pick<BootOptions, "pipelines" | "without"> = {}): Promise<Site> {
    const blocks = join(dir, "blocks.json");
    writeFileSync(blocks, JSON.stringify(blockSchema([{ ...extractBlockDef(readFileSync(BLOCK_FILE, "utf8"), BLOCK_FILE), name: "inputs" }])));
    process.env.KESTREL_APP_ROOT = dir;
    process.env.KESTREL_BLOCK_SCHEMA = blocks;
    const preset = await bootPlaygroundPreset(dir, { roles: { admin: ["*"] }, anonymous: ["media.read"] }, {
      collections: { inputs: inputsType, notes, facts, settings },
      collectionsUi: { inputs: inputsUi, notes: { ...inputsUi, workflow: { field: "status", live: "published", draft: "draft", done: "finished" } }, facts: inputsUi, settings: { ...playgroundUi.settings, fieldOverrides: { ...playgroundUi.settings?.fieldOverrides, ...inputsUi.fieldOverrides } } },
      features: ["eventsQueue", "transfer", "workflow"],
      without: ["ratelimit", "delivery", "links", "redirects", "images", "audit", "insights", "presence", "inbox"],
      workingCopy: true,
      logger: silentLogger,
      modules: (modules) => modules.map((entry) => ({ ...entry, config: { ...boundaryCast<Json>(effectiveModuleConfig(entry), "host"), ...PATIENT[entry.use] } })),
      ...options,
    });
    const site = new Site(preset);
    const page = await site.created(BLOCK, {});
    const picture = await site.run<Stored>("uploadMedia", { files: [{ field: "file", filename: "picture.png", contentType: "image/png", data: new Uint8Array(blankPng(4, 4)) }] });
    site.target = { page: page.id, picture: picture.id };
    return site;
  }

  async stop(): Promise<void> {
    await this.kestrel.stop();
    delete process.env.KESTREL_APP_ROOT;
    delete process.env.KESTREL_BLOCK_SCHEMA;
  }

  /** Starts a new session where the last one is so old that some runs would ask for the password again. */
  private async signIn(): Promise<void> {
    if (Date.now() - this.signedInAt < 120_000) return;
    this.headers = await this.preset.login("admin", ADMIN_PASSWORD);
    this.signedInAt = Date.now();
  }

  /** The result of a run as the administrator. Throws a {@link Refusal} where the run did not take what it got. */
  async run<T = Json>(pipeline: string, input: RunInput = {}): Promise<T> {
    await this.signIn();
    const { status, error, result } = await this.preset.call(pipeline, pipeline, { headers: this.headers, ...input, query: { locale: "de", ...input.query } });
    if (REFUSED.includes(status)) throw new Refusal(`${pipeline} answered ${status} ${error ?? ""}`);
    if (status !== 200) throw new Error(`${pipeline} answered ${status} ${error ?? ""}`);
    return boundaryCast<T>(result, "host");
  }

  /** What a transfer file with `locales` says about the collection of `place`. */
  manifestOf({ collection }: Place, locales: string[]): CollectionManifest {
    const entry = this.kestrel.config.modules.find(({ use }) => use === "@michaelthielemann/kestrel-content-default");
    if (entry === undefined) throw new Error("the site has no content");
    const { types } = boundaryCast<{ types: Record<string, Pick<CollectionManifest, "kind"> & { fields: Record<string, { type: CollectionManifest["fields"][string] }> }> }>(effectiveModuleConfig(entry), "host");
    const type = types[collection];
    if (type === undefined) throw new Error(`the site has no ${collection}`);
    return { kind: type.kind, locales, fields: Object.fromEntries(Object.entries(type.fields).map(([name, field]) => [name, field.type])), count: 0 };
  }

  /** The whole content of an entry of its own with `values` at `place`. */
  content(place: Place, values: Values): Json {
    this.slugs += 1;
    return { ...REQUIRED[place.collection](`seite-${this.slugs}`), ...place.holding(values) };
  }

  created(place: Place, values: Values): Promise<Stored> {
    return this.run<Stored>(`create${wordOf(place)}`, { body: { locale: "de", ...this.content(place, values) } });
  }

  read(place: Place, id: string, locale = "de"): Promise<Stored> {
    return this.run<Stored>(READ_OF_ONE.get(place.collection) ?? `readAny${wordOf(place)}`, { params: { id }, query: { locale } });
  }

  /** The `query` of a write on the entry `id` as it is stored now. */
  async expecting(place: Place, id: string, locale = "de"): Promise<Record<string, string>> {
    return { locale, expectedUpdatedAt: String((await this.read(place, id, locale)).updatedAt ?? 0) };
  }

  async update(place: Place, id: string, content: Json, locale = "de"): Promise<Stored> {
    return this.run<Stored>(`update${wordOf(place)}`, { params: { id }, query: { ...(await this.expecting(place, id)), locale }, body: { locale, ...content } });
  }

  /** Takes every value away from the fields at `place` of the entry `id`, or of the only entry of its collection. */
  async empty(place: Place, id: string): Promise<void> {
    const nothing = place.path.length > 0 ? {} : Object.fromEntries(Object.keys(INPUT_FIELDS).filter((name) => name in inputsType.fields).map((name) => [name, null]));
    const emptied = READ_OF_ONE.has(place.collection) ? await this.set(place, {}) : await this.update(place, id, this.content(place, nothing));
    if (Object.values(valuesAt(place, emptied) ?? {}).some((value) => value !== null)) throw new Error(`the ${place.name} still holds a value`);
  }

  /** Writes the only entry of the collection of `place` with `values` and nothing else that is optional. */
  async set(place: Place, values: Values): Promise<Stored> {
    return this.run<Stored>(`set${collectionNames(place.collection).plural}`, { query: await this.expecting(place, ""), body: { locale: "de", ...this.content(place, values) } });
  }
}

export interface Stored extends Json {
  id: string;
  updatedAt: number;
}

/** The word a pipeline's name has for the collection of `place`. */
export const wordOf = ({ collection }: Pick<Place, "collection">): string => collectionNames(collection).singular;
