import type { TriggerConfig } from "@michaelthielemann/kestrel/defineConfig";
import { isAtomicGroup } from "@michaelthielemann/kestrel/definePipeline";
import type { PresetEntry } from "./compose";

/** The step argument that makes a content write refuse a request without `expectedUpdatedAt`. */
export const PRECONDITION_REQUIRED = "expectedUpdatedAt=required";

/** The content writes `content-default` can make refuse a request without `expectedUpdatedAt`. */
export type GuardedWriteStep = `content.${"set" | "update" | "removeTranslation" | "markTranslationCurrent"}:${string}`;

/** Matches the `content.*` write steps that can refuse a request without `expectedUpdatedAt`. */
export const GUARDED_WRITE = /^content\.(?:set|update|removeTranslation|markTranslationCurrent):([^?]+)(\?.*)?$/;

/** The collection a `content.set:`, `content.update:`, `content.removeTranslation:` or `content.markTranslationCurrent:` step writes, read by the part before `?`; `undefined` for any other step. */
export function guardedWriteTarget(step: string): string | undefined {
  return GUARDED_WRITE.exec(step)?.[1];
}

/** Whether `step` is a guarded content write that already requires `expectedUpdatedAt`. */
export function requiresPrecondition(step: string): boolean {
  const query = GUARDED_WRITE.exec(step)?.[2];
  return query !== undefined && query.slice(1).split("&").includes(PRECONDITION_REQUIRED);
}

/**
 * `step` refusing a write without `expectedUpdatedAt`, for a pipeline written by hand:
 * `requirePrecondition("content.update:pages")` is `"content.update:pages?expectedUpdatedAt=required"`. A step that
 * already requires it is returned unchanged.
 */
export function requirePrecondition<S extends GuardedWriteStep>(step: S): S | `${S}?${typeof PRECONDITION_REQUIRED}` {
  return requiresPrecondition(step) ? step : `${step}?${PRECONDITION_REQUIRED}`;
}

/**
 * The pipelines `triggers` serve over HTTP and nothing else runs: a pipeline also run by an event or a schedule never
 * gets `expectedUpdatedAt`, so its writes cannot require it.
 */
export function servedPipelines(triggers: readonly TriggerConfig[]): Set<string> {
  const runByHost = new Set(triggers.flatMap((trigger) => ("http" in trigger ? [] : [trigger.pipeline])));
  return new Set(triggers.flatMap((trigger) => ("http" in trigger && !runByHost.has(trigger.pipeline) ? [trigger.pipeline] : [])));
}

/** The collections the guarded content writes of `pipelines` write. */
export function guardedWriteTargets(pipelines: Partial<Record<string, readonly PresetEntry[]>>): Set<string> {
  return new Set(Object.values(pipelines).flatMap((entries) => (entries ?? []).flatMap((entry) => (isAtomicGroup(entry) ? [...entry.atomic] : [entry]))).flatMap((step) => {
    const target = guardedWriteTarget(step);
    return target === undefined ? [] : [target];
  }));
}

const TRANSITION_WRITE = /^workflow\.apply:([^?]+)\?/;

/** The step that makes a workflow transition of `collection` refuse a request without `expectedUpdatedAt`, or one for another version. */
export function expectStep(collection: string): string {
  return `content.expect:${collection}`;
}

/** The collection a `workflow.apply:` step runs a transition of; `undefined` for any other step. */
export function transitionTarget(step: string): string | undefined {
  return TRANSITION_WRITE.exec(step)?.[1];
}

function transitionsOf(entry: PresetEntry): string[] {
  return (isAtomicGroup(entry) ? [...entry.atomic] : [entry]).flatMap((step) => {
    const target = transitionTarget(step);
    return target === undefined ? [] : [target];
  });
}

function guarded(step: string, lastWriteWins: ReadonlySet<string>): string {
  const target = guardedWriteTarget(step);
  if (target === undefined || lastWriteWins.has(target)) return step;
  if (step.endsWith("?origin=trash")) return step.replace("?", `?${PRECONDITION_REQUIRED}&`);
  return step.includes("?") ? step : `${step}?${PRECONDITION_REQUIRED}`;
}

/**
 * `pipelines` with every guarded content write of a collection not in `lastWriteWins`, in a pipeline of `served`,
 * requiring `expectedUpdatedAt`. A pipeline run by an event or a schedule never carries the parameter, so its writes
 * stay as they are.
 */
export function withPreconditions(pipelines: Record<string, PresetEntry[]>, lastWriteWins: ReadonlySet<string>, served: ReadonlySet<string>): Record<string, PresetEntry[]> {
  return Object.fromEntries(Object.entries(pipelines).map(([name, entries]) => [
    name,
    served.has(name) ? entries.flatMap((entry): PresetEntry[] => withExpect(isAtomicGroup(entry) ? { atomic: entry.atomic.map((step) => guarded(step, lastWriteWins)) } : guarded(entry, lastWriteWins), entries, lastWriteWins)) : entries,
  ]));
}

function withExpect(entry: PresetEntry, all: readonly PresetEntry[], lastWriteWins: ReadonlySet<string>): PresetEntry[] {
  const before = all.slice(0, all.indexOf(entry)).flatMap((other) => (isAtomicGroup(other) ? [...other.atomic] : [other]));
  const missing = transitionsOf(entry).filter((target) => !lastWriteWins.has(target) && !before.includes(expectStep(target)));
  return [...[...new Set(missing)].map(expectStep), entry];
}

/** The guarded content writes of `entries` whose collection is not in `lastWriteWins` and that do not require `expectedUpdatedAt`. */
export function unguardedWrites(entries: readonly PresetEntry[], lastWriteWins: ReadonlySet<string>): string[] {
  const steps = entries.flatMap((entry) => (isAtomicGroup(entry) ? [...entry.atomic] : [entry]));
  return steps.filter((step, index) => {
    const transition = transitionTarget(step);
    if (transition !== undefined) return !lastWriteWins.has(transition) && !steps.slice(0, index).includes(expectStep(transition));
    const target = guardedWriteTarget(step);
    return target !== undefined && !lastWriteWins.has(target) && !requiresPrecondition(step);
  });
}
