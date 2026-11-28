import { pipelineSteps } from "@michaelthielemann/kestrel/definePipeline";
import type { PipelineEntry } from "@michaelthielemann/kestrel/definePipeline";
import { isGenericCollection, publicCollectionSteps } from "../../pipelines/collections";
import type { CollectionModel } from "../../pipelines/collections";
import { resolveWorkflow, type WorkflowUi } from "../../collections-ui/workflow";
import { moduleConfigForStep, type ConfigEntry, type ModuleLike } from "./modules";

export interface PipelineShape {
  name: string;
  steps: readonly PipelineEntry<string>[];
}

export interface StatusFilterProblem {
  collection: string;
  pipeline: string;
  expected: string;
  actual: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function contentCollections(config: unknown): Record<string, CollectionModel> {
  if (!isRecord(config) || !isRecord(config.types)) return {};
  const collections: Record<string, CollectionModel> = {};
  for (const [name, type] of Object.entries(config.types)) {
    if (!isRecord(type) || !isRecord(type.fields)) continue;
    collections[name] = { kind: type.kind === "single" ? "single" : "multi", fields: type.fields };
  }
  return collections;
}

const LIST_SORTABLE = "sortable";

function withoutSortable(step: string, model: CollectionModel): string {
  const [base = step, query] = step.split("?", 2);
  if (query === undefined || Object.hasOwn(model.fields, LIST_SORTABLE)) return step;
  const kept = query.split("&").filter((part) => decodeURIComponent(part.split("=", 1)[0] ?? "") !== LIST_SORTABLE);
  return kept.length === 0 ? base : `${base}?${kept.join("&")}`;
}

const RESOLVE_STEPS = new Set(["site.resolve", "site.resolveLinks"]);
const SIGNED_IN_STEP = "authn.requireUser";

function resolveStepProblems(
  collections: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi>,
  pipeline: string,
  steps: readonly string[],
): StatusFilterProblem[] {
  const signedIn = steps.indexOf(SIGNED_IN_STEP);
  const problems: StatusFilterProblem[] = [];
  for (const [index, step] of steps.entries()) {
    if (signedIn !== -1 && index > signedIn) break;
    const [base = step, query = ""] = step.split("?", 2);
    const separator = base.indexOf(":");
    if (separator === -1 || !RESOLVE_STEPS.has(base.slice(0, separator))) continue;
    const collection = base.slice(separator + 1);
    const model = collections[collection];
    if (model === undefined || !isGenericCollection(collection)) continue;
    const workflow = resolveWorkflow(collection, model, collectionsUi[collection]);
    if (workflow === undefined) continue;
    const params = new URLSearchParams(query);
    if (params.get(workflow.field) === workflow.live) continue;
    params.set(workflow.field, workflow.live);
    problems.push({ collection, pipeline, expected: `${base}?${params.toString()}`, actual: step });
  }
  return problems;
}

/**
 * The public reads that do not filter on the workflow status the collection UI declares: the list and
 * read pipelines the preset builds for each generic collection, and every `site.resolve` or
 * `site.resolveLinks` step on such a collection that does not run behind `authn.requireUser`. The list step may
 * carry the `sortable` argument, which restricts the sort and not the rows, unless the collection has a field of that name.
 */
export function statusFilterProblems(
  collections: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi>,
  pipelines: readonly PipelineShape[],
): StatusFilterProblem[] {
  const byName = new Map(pipelines.map((pipeline) => [pipeline.name, pipelineSteps(pipeline.steps)]));
  const problems: StatusFilterProblem[] = [];
  for (const [name, model] of Object.entries(collections)) {
    if (!isGenericCollection(name)) continue;
    for (const expected of publicCollectionSteps(name, model, collectionsUi[name])) {
      const steps = byName.get(expected.pipeline);
      if (steps === undefined) continue;
      const actual = steps.find((step) => step === expected.base || step.startsWith(`${expected.base}?`));
      if (actual === undefined) continue;
      if ((expected.base.startsWith("content.list:") ? withoutSortable(actual, model) : actual) === expected.step) continue;
      problems.push({ collection: name, pipeline: expected.pipeline, expected: expected.step, actual });
    }
  }
  for (const [pipeline, steps] of byName) problems.push(...resolveStepProblems(collections, collectionsUi, pipeline, steps));
  return problems;
}

export function statusFilterFailure(problems: readonly StatusFilterProblem[]): string | undefined {
  if (problems.length === 0) return undefined;
  const lines = problems.map(
    (problem) => `  ${problem.collection}: pipeline "${problem.pipeline}" runs "${problem.actual}" but the declared workflow needs "${problem.expected}"`,
  );
  return [
    "collections-ui: the public read pipelines do not filter on the declared workflow status",
    ...lines,
    "  fix: pass the same map to the preset – definePreset({ modules, features, collections, collectionsUi })",
  ].join("\n");
}

/** The status-filter failure of a project whose `content.list` step `contentOwner` provides, `undefined` when its public read pipelines filter as declared. */
export function projectStatusFilterFailure(
  modules: readonly ModuleLike[],
  configModules: readonly ConfigEntry[],
  contentOwner: string | undefined,
  collectionsUi: Record<string, WorkflowUi>,
  pipelines: readonly PipelineShape[],
): string | undefined {
  const content = moduleConfigForStep(modules, configModules, contentOwner);
  const shapes = pipelines.map((pipeline) => ({ name: pipeline.name, steps: pipeline.steps }));
  return statusFilterFailure(statusFilterProblems(contentCollections(content), collectionsUi, shapes));
}
