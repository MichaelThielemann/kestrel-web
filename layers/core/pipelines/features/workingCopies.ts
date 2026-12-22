import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import type { TriggerConfig } from "@michaelthielemann/kestrel/defineConfig";
import { isAtomicGroup } from "@michaelthielemann/kestrel/definePipeline";
import type { PresetStep } from "../../module-registry";
import type { PresetContext } from "../base";
import { bodyOf, lastStepOf } from "../compose";
import type { Patch, PresetEntry } from "../compose";
import { resolveWorkflow } from "../../collections-ui/workflow";
import { collectionNames, isGenericCollection, uncapitalize, DEFAULT_COLLECTIONS } from "../collections";
import type { CollectionModel } from "../collections";
import type { Feature } from "../checkPreset";
import { isRecord } from "../module-config";
import { liveStateLocked, liveWriteRule } from "../workflow";

export const WORKING_COPY_REVISIONS_MODULE = "@michaelthielemann/kestrel-revisions-default";

/** The `workingCopies` the revisions module entry in `modules` is configured with; empty without an entry. */
export function workingCopiesOf(modules: readonly { use: string; config?: unknown }[]): string[] {
  const entry = modules.find((candidate) => candidate.use === WORKING_COPY_REVISIONS_MODULE);
  const config: unknown = entry === undefined ? undefined : effectiveModuleConfig(entry);
  const listed = isRecord(config) ? config.workingCopies : undefined;
  return Array.isArray(listed) ? listed.filter((name): name is string => typeof name === "string") : [];
}

export interface WorkingCopyPipelineNames {
  read: string;
  save: string;
  apply: string;
  discard: string;
  list: string;
}

export function workingCopyPipelineNames(name: string): WorkingCopyPipelineNames {
  const { singular, plural } = collectionNames(name);
  return { read: `${uncapitalize(singular)}WorkingCopy`, save: `save${singular}WorkingCopy`, apply: `apply${singular}WorkingCopy`, discard: `discard${singular}WorkingCopy`, list: `list${plural}WorkingCopies` };
}

/** The permission that applies a copy and whether a person who saved into it may not: what the transitions into the live state require, else plain write access. */
export function applyRule(context: PresetContext, name: string): { permission: string; distinctEditor: boolean } {
  const rule = liveWriteRule(context.modules ?? [], context.collections ?? DEFAULT_COLLECTIONS, name);
  return rule === undefined || "problem" in rule ? { permission: `${name}.write`, distinctEditor: false } : rule;
}

export function workingCopyTriggers(name: string): TriggerConfig[] {
  const names = workingCopyPipelineNames(name);
  return [
    { http: `GET /admin/${name}/working-copies`, pipeline: names.list },
    { http: `GET /admin/${name}/:id/working-copy`, pipeline: names.read },
    { http: `PUT /admin/${name}/:id/working-copy`, pipeline: names.save },
    { http: `POST /admin/${name}/:id/working-copy/apply`, pipeline: names.apply },
    { http: `DELETE /admin/${name}/:id/working-copy`, pipeline: names.discard },
  ];
}

export function workingCopyPatches(name: string): Patch<Feature, PresetStep>[] {
  const { singular, plural } = collectionNames(name);
  return [
    { pipeline: `update${singular}`, steps: [`revisions.keepLive:${name}`], at: "before", anchor: `content.update:${name}` },
    { pipeline: `update${singular}`, steps: [`revisions.dropCopy:${name}?absorb=true`], at: "after", anchor: `content.update:${name}` },
    { pipeline: `listAll${plural}`, steps: [`revisions.markCopies:${name}`], at: "after", anchor: `content.list:${name}` },
  ];
}

function validationHead(update: readonly PresetEntry[]): PresetEntry[] {
  const body = bodyOf(update, 2, 1);
  const group = body.findIndex(isAtomicGroup);
  return group === -1 ? body : body.slice(0, group);
}

function withoutKeepLive(entry: PresetEntry, name: string): PresetEntry {
  if (!isAtomicGroup(entry)) return entry;
  const absorb = `revisions.dropCopy:${name}?absorb=true`;
  return { atomic: entry.atomic.filter((step) => step !== `revisions.keepLive:${name}`).map((step) => (step === absorb ? `revisions.dropCopy:${name}` : step)) };
}

/** The five pipelines of one collection, built from its composed `update` and `listAll`. */
export function workingCopyPipelines(context: PresetContext, name: string, update: readonly PresetEntry[], listAll: readonly PresetEntry[] | undefined): Record<string, PresetEntry[]> {
  const { singular, event } = collectionNames(name);
  const names = workingCopyPipelineNames(name);
  const { permission, distinctEditor } = applyRule(context, name);
  const distinct = distinctEditor ? "?distinctEditor=true" : "";
  const write = ["authn.requireUser", `authz.require:${name}.write`];
  const updated = `events.emit:${event}.updated`;
  if (lastStepOf(update) !== updated) {
    throw new Error(`preset: feature "revisions" expects pipeline "update${singular}" to end with "${updated}"`);
  }
  const pipelines: Record<string, PresetEntry[]> = {
    [names.read]: [...write, `revisions.readCopy:${name}`],
    [names.save]: [...write, ...validationHead(update), `revisions.saveCopy:${name}${distinct}`],
    [names.apply]: ["authn.requireUser", `authz.require:${permission}`, `revisions.applyCopy:${name}${distinct}`, ...bodyOf(update, 2, 1).map((entry) => withoutKeepLive(entry, name)), updated],
    [names.discard]: [...write, `revisions.dropCopy:${name}`],
  };
  if (listAll !== undefined) {
    pipelines[names.list] = listAll.map((entry) => (entry === `content.list:${name}` ? `revisions.listCopies:${name}` : entry));
  }
  return pipelines;
}

/** What is wrong with the collections the revisions module keeps working copies for; empty when each can be composed. */
export function workingCopyFindings(context: PresetContext, revisionsEnabled: boolean): { code: string; message: string }[] {
  const collections = context.collections ?? DEFAULT_COLLECTIONS;
  const findings: { code: string; message: string }[] = [];
  const listed = context.workingCopies ?? [];
  if (listed.length > 0 && !revisionsEnabled) {
    findings.push({ code: "preset/working-copy-without-revisions", message: 'preset: "workingCopies" of the revisions module needs the feature "revisions" – without it no pipeline saves or applies a copy' });
    return findings;
  }
  for (const name of listed) {
    const model: CollectionModel | undefined = collections[name];
    if (model === undefined || model.kind !== "multi" || !isGenericCollection(name)) {
      findings.push({ code: "preset/working-copy-unknown-collection", message: `preset: "workingCopies" names "${name}", which is not a multi collection of the model` });
      continue;
    }
    if (resolveWorkflow(name, model, context.collectionsUi?.[name]) === undefined) {
      findings.push({ code: "preset/working-copy-without-status", message: `preset: "workingCopies" names "${name}", which has no status field with a live value – nothing there is ever live, so no copy would be kept` });
      continue;
    }
    if (liveStateLocked(context.modules ?? [], collections, name)) {
      findings.push({ code: "preset/working-copy-locked-live", message: `preset: the live state of "${name}" is locked, so applying a working copy would be refused like any write – take the lock off the live state; with a working copy the live content changes only by applying one` });
    }
    const rule = liveWriteRule(context.modules ?? [], collections, name);
    if (rule !== undefined && "problem" in rule) {
      findings.push({ code: "preset/working-copy-live-permission", message: `preset: a working copy of "${name}" is applied under the permission of the transitions into the live state, but ${rule.problem} – give them one permission, or take the collection out of "workingCopies"` });
    }
  }
  return findings;
}
