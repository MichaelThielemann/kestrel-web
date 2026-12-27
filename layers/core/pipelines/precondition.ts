import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import { isAtomicGroup } from '@michaelthielemann/kestrel/definePipeline'
import type { PresetEntry } from './compose'

/** The step argument that makes a content write refuse a request without `expectedUpdatedAt`. */
export const PRECONDITION_REQUIRED = 'expectedUpdatedAt=required'

/** The content writes `content-default` can make refuse a request without `expectedUpdatedAt`. */
export type GuardedWriteStep = `content.${'set' | 'update' | 'removeTranslation' | 'markTranslationCurrent'}:${string}`

/** Matches the `content.*` write steps that can refuse a request without `expectedUpdatedAt`. */
export const GUARDED_WRITE = /^content\.(?:set|update|removeTranslation|markTranslationCurrent):([^?]+)(\?.*)?$/

/** The collection a `content.set:`, `content.update:`, `content.removeTranslation:` or `content.markTranslationCurrent:` step writes, read by the part before `?`; `undefined` for any other step. */
export function guardedWriteTarget(step: string): string | undefined {
  return GUARDED_WRITE.exec(step)?.[1]
}

/** Whether `step` is a guarded content write that already requires `expectedUpdatedAt`. */
export function requiresPrecondition(step: string): boolean {
  const query = GUARDED_WRITE.exec(step)?.[2]
  return query !== undefined && query.slice(1).split('&').includes(PRECONDITION_REQUIRED)
}

/**
 * `step` refusing a write without `expectedUpdatedAt`, for a pipeline written by hand:
 * `requirePrecondition("content.update:pages")` is `"content.update:pages?expectedUpdatedAt=required"`. A step that
 * already requires it is returned unchanged.
 */
export function requirePrecondition<S extends GuardedWriteStep>(step: S): S | `${S}?${typeof PRECONDITION_REQUIRED}` {
  return requiresPrecondition(step) ? step : `${step}?${PRECONDITION_REQUIRED}`
}

/**
 * The pipelines `triggers` serve over HTTP and nothing else runs: a pipeline also run by an event or a schedule never
 * gets `expectedUpdatedAt`, so its writes cannot require it.
 */
export function servedPipelines(triggers: readonly TriggerConfig[]): Set<string> {
  const runByHost = new Set(triggers.flatMap((trigger) => ('http' in trigger ? [] : [trigger.pipeline])))
  return new Set(
    triggers.flatMap((trigger) => ('http' in trigger && !runByHost.has(trigger.pipeline) ? [trigger.pipeline] : [])),
  )
}

/** The collections the guarded content writes of `pipelines` write, and `media` where one writes a media item or its framing. */
export function guardedWriteTargets(pipelines: Partial<Record<string, readonly PresetEntry[]>>): Set<string> {
  return new Set(
    Object.values(pipelines)
      .flatMap((entries) => (entries ?? []).flatMap((entry) => (isAtomicGroup(entry) ? [...entry.atomic] : [entry])))
      .flatMap((step) => {
        const target = precedingExpect(step)?.target === MEDIA_TARGET ? MEDIA_TARGET : guardedWriteTarget(step)
        return target === undefined ? [] : [target]
      }),
  )
}

const TRANSITION_WRITE = /^workflow\.apply:([^?]+)\?/

/** The step that makes a workflow transition of `collection` refuse a request without `expectedUpdatedAt`, or one for another version. */
export function expectStep(collection: string): string {
  return `content.expect:${collection}`
}

/** The step that refuses a delete in `collection` for another version than the stored one, where the request names one. */
export function expectSentStep(collection: string): `content.expect:${string}?optional` {
  return `content.expect:${collection}?optional`
}

/** The collection a `workflow.apply:` step runs a transition of; `undefined` for any other step. */
export function transitionTarget(step: string): string | undefined {
  return TRANSITION_WRITE.exec(step)?.[1]
}

/** The step that writes a media item, and the name it has in `lastWriteWins`. */
export const MEDIA_WRITE = 'media.update'
const MEDIA_TARGET = 'media'

/** The step that makes a change of the texts of a media item refuse a request without `expectedUpdatedAt`. */
export const EXPECT_TEXTS = 'media.expectTexts'

/** The step that stores the focus and crops of an image; `media` in `lastWriteWins` stands for it too. */
export const FRAMING_WRITE = 'images.setFraming'

/** The step that makes a change of the focus and crops of an image refuse a request without `expectedUpdatedAt`. */
export const EXPECT_FRAMING = 'images.expectFraming'

/** The step a write relies on to be refused without `expectedUpdatedAt`, and the name in `lastWriteWins` that leaves it out. */
export interface PrecedingExpect {
  target: string
  step: string
}

/** What has to stand before `step`, a workflow transition or a write of a media item or of its framing; `undefined` for any other step. */
export function precedingExpect(step: string): PrecedingExpect | undefined {
  if (step === MEDIA_WRITE) return { target: MEDIA_TARGET, step: EXPECT_TEXTS }
  if (step === FRAMING_WRITE) return { target: MEDIA_TARGET, step: EXPECT_FRAMING }
  const target = transitionTarget(step)
  return target === undefined ? undefined : { target, step: expectStep(target) }
}

function guarded(step: string, lastWriteWins: ReadonlySet<string>): string {
  const target = guardedWriteTarget(step)
  if (target === undefined || lastWriteWins.has(target)) return step
  if (step.endsWith('?origin=trash')) return step.replace('?', `?${PRECONDITION_REQUIRED}&`)
  return step.includes('?') ? step : `${step}?${PRECONDITION_REQUIRED}`
}

/**
 * `pipelines` with every guarded content write of a collection not in `lastWriteWins`, in a pipeline of `served`,
 * requiring `expectedUpdatedAt`, and the step that requires it before a workflow transition and before the write of a
 * media item or of its framing. A pipeline run by an event or a schedule never carries the parameter, so its writes
 * stay as they are.
 */
export function withPreconditions(
  pipelines: Record<string, PresetEntry[]>,
  lastWriteWins: ReadonlySet<string>,
  served: ReadonlySet<string>,
): Record<string, PresetEntry[]> {
  return Object.fromEntries(
    Object.entries(pipelines).map(([name, entries]) => [
      name,
      served.has(name)
        ? entries.flatMap((entry): PresetEntry[] =>
            withExpect(
              isAtomicGroup(entry)
                ? { atomic: entry.atomic.map((step) => guarded(step, lastWriteWins)) }
                : guarded(entry, lastWriteWins),
              entries,
              lastWriteWins,
            ),
          )
        : entries,
    ]),
  )
}

function withExpect(
  entry: PresetEntry,
  all: readonly PresetEntry[],
  lastWriteWins: ReadonlySet<string>,
): PresetEntry[] {
  const before = all
    .slice(0, all.indexOf(entry))
    .flatMap((other) => (isAtomicGroup(other) ? [...other.atomic] : [other]))
  const expected = (isAtomicGroup(entry) ? [...entry.atomic] : [entry]).flatMap((step) => precedingExpect(step) ?? [])
  const missing = expected.filter(({ target, step }) => !lastWriteWins.has(target) && !before.includes(step))
  return [...new Set(missing.map(({ step }) => step)), entry]
}

/** The guarded writes of `entries`, of content and of media items, whose collection is not in `lastWriteWins` and that do not require `expectedUpdatedAt`. */
export function unguardedWrites(entries: readonly PresetEntry[], lastWriteWins: ReadonlySet<string>): string[] {
  const steps = entries.flatMap((entry) => (isAtomicGroup(entry) ? [...entry.atomic] : [entry]))
  return steps.filter((step, index) => {
    const expected = precedingExpect(step)
    if (expected !== undefined)
      return !lastWriteWins.has(expected.target) && !steps.slice(0, index).includes(expected.step)
    const target = guardedWriteTarget(step)
    return target !== undefined && !lastWriteWins.has(target) && !requiresPrecondition(step)
  })
}
