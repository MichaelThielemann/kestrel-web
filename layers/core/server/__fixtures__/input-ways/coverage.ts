import type { Kestrel } from "@michaelthielemann/kestrel";
import { collectionNames } from "../../../pipelines/collections";
import { PLACES } from "./site";

type Pipeline = ReturnType<Kestrel["describe"]>["pipelines"][number];

/** The writing steps that take the values of an entry from one place to another, in the modules that hold entries. */
const CARRYING = [
  "bulk.loadEntry", "content.create", "content.createWithId", "content.set", "content.trash", "content.trashTranslation", "content.update",
  "revisions.record", "revisions.saveCopy", "transfer.appendExport", "transfer.loadEntry", "workflow.apply", "workflow.applyScheduled",
];

/** Their other writing steps, which carry no value of an entry. */
const OTHERS = [
  "bulk.advance", "bulk.cancel", "bulk.recordCorrectedWrite", "bulk.recordRestore", "bulk.recordWrite", "bulk.remove", "bulk.removeUser", "bulk.retry", "bulk.start",
  "content.anonymizeTrashActor", "content.dropTrash", "content.markTranslationCurrent", "content.purgeTrash", "content.remove", "content.removeTranslation",
  "revisions.dropCopy", "revisions.label", "revisions.prune", "revisions.reassignAuthor", "revisions.removeTrashed",
  "transfer.advance", "transfer.cancelJob", "transfer.check", "transfer.confirm", "transfer.createUpload", "transfer.loadExportChunk", "transfer.recordCheck", "transfer.recordWrite", "transfer.retry", "transfer.stage", "transfer.startExport", "transfer.sweep", "transfer.uploadPart",
  "workflow.emitDue", "workflow.emitMissed", "workflow.reassignActor", "workflow.remove", "workflow.schedule", "workflow.unschedule",
];

/** The modules that write, but never the values of an entry. */
const OTHER_MODULES = [
  "audit/persistence", "authn/multi", "delivery/static", "events/queue", "images/default", "inbox/default", "links/default", "media/default",
  "presence/memory", "ratelimit/memory", "redirects/default", "references/default", "replication/sqlite", "site/default",
];

const wordsOf = (collections: readonly string[]): string[] => collections.map(collectionNames).flatMap(({ singular, plural }) => [singular, plural]);
/** The other collections of the playground. */
const OTHER_COLLECTIONS = new RegExp(`(${wordsOf(["blog", "departments", "team"]).join("|")})(?=[A-Z]|$)`);
const SURVEYED = wordsOf(PLACES.map(({ collection }) => collection));

const LEFT_OUT: readonly { reason: string; matches: (name: string, ran: ReadonlySet<string>) => boolean }[] = [
  { reason: "the redirects, whose rules have a form of their own", matches: (name) => /Redirects$/.test(name) },
  { reason: "files with their texts, and accounts, which are no entries of a collection", matches: (name) => /(Media|MediaDetails|MediaFraming|MediaItem|MediaItems|User|Users)$/.test(name) },
  { reason: "the check of a second language, for a collection without languages", matches: (name) => name === "checkUpdateInputs" },
  { reason: "other collections, by a way that runs here for one of the test", matches: (name, ran) => OTHER_COLLECTIONS.test(name) && SURVEYED.some((word) => ran.has(name.replace(OTHER_COLLECTIONS, word))) },
];

const stepName = (spec: string): string => spec.replace(/[:?].*$/, "");

/** What the survey does not cover, from the pipelines of a site with everything on and the names of those that ran. */
export interface Coverage {
  /** Writing steps nobody has said of whether they carry the values of an entry. */
  unclassified: string[];
  /** Entries of the lists above that no pipeline has a use for. */
  unused: string[];
  /** Pipelines that carry values and did not run. */
  missed: string[];
  /** Those left out on purpose, by the reason. */
  gaps: { reason: string; items: string[] }[];
}

export function coverageOf(pipelines: readonly Pipeline[], ran: ReadonlySet<string>): Coverage {
  const writing = pipelines.flatMap(({ steps }) => steps.filter(({ description }) => description.effect === "write").map(({ spec, module }) => ({ name: stepName(spec), module })));
  const names = new Set(writing.map(({ name }) => name));
  const modules = new Set(writing.map(({ module }) => module));
  const left = pipelines.filter(({ name, steps }) => !ran.has(name) && steps.some(({ spec }) => CARRYING.includes(stepName(spec)))).map(({ name }) => name);
  const reasonOf = (name: string) => LEFT_OUT.find(({ matches }) => matches(name, ran))?.reason;
  const gaps = LEFT_OUT.map(({ reason }) => ({ reason, items: left.filter((name) => reasonOf(name) === reason) }));
  return {
    unclassified: [...new Set(writing.filter(({ name, module }) => !OTHER_MODULES.includes(module) && !CARRYING.includes(name) && !OTHERS.includes(name)).map(({ name }) => name))].sort(),
    unused: [...[...CARRYING, ...OTHERS].filter((name) => !names.has(name)), ...OTHER_MODULES.filter((name) => !modules.has(name)), ...gaps.filter(({ items }) => items.length === 0).map(({ reason }) => reason)].sort(),
    missed: left.filter((name) => reasonOf(name) === undefined).sort(),
    gaps,
  };
}
