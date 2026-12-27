import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import type { PresetStep } from '../module-registry'
import type { PresetEntry } from './compose'
import { anonymousHolds } from './field-grants'
import { MEDIA_TRASH_MODULE } from './media-trash'
import { isRecord, isWritten, parsedConfigOf, valueOf } from './module-config'
import type { PresetSink } from './checkPreset'

/** The media-default config key that lets `media.replace` put new bytes under an existing item's URL; `presetModuleConfig()` writes it when `media.replaceOriginals` is `true`. */
export const MEDIA_REPLACE_KEY = 'replaceOriginals'

const MEDIA_REPLACE_PIPELINE = 'replaceMedia'
const AUTHZ_MODULE = '@michaelthielemann/kestrel-authz-roles'
const GENERATE_VARIANTS_PIPELINE = 'generateImageVariants'
const ETAG_GRANT = 'headers.etag'

/** The pipeline that renders image variants again from a replaced original. */
export const REFRESH_VARIANTS_PIPELINE = 'refreshImageVariants'

/** The event the replace pipeline emits once the bytes of a media item are replaced. */
export const MEDIA_REPLACE_EVENT = 'media.replaced'

/** Whether `modules` configure media-default with `replaceOriginals: true`, which is what composes the replace pipeline. */
export function mediaReplaceEnabled(modules: readonly { use: string; config?: unknown }[] | undefined): boolean {
  const entry = modules?.find((candidate) => candidate.use === MEDIA_TRASH_MODULE)
  const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
  return typeof config === 'object' && config !== null && Reflect.get(config, MEDIA_REPLACE_KEY) === true
}

/** The replace pipeline before any feature adds its steps. */
export function mediaReplacePipelines(): Record<string, PresetEntry<PresetStep>[]> {
  return {
    [MEDIA_REPLACE_PIPELINE]: [
      'authn.requireUser',
      'authz.require:media.write',
      'media.replace',
      `events.emit:${MEDIA_REPLACE_EVENT}`,
    ],
  }
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
}

/**
 * Reports a hand-written `authz-roles` entry whose anonymous `mediaFile` grant lacks `headers.etag` while media-default
 * has `replaceOriginals: true`: the `etag` header of an original is cut, so a browser or CDN never revalidates it and
 * keeps showing the replaced file.
 */
export function validateReplaceEtagGrant(
  modules: readonly { use: string; config?: unknown }[],
  sink: PresetSink,
): void {
  if (!mediaReplaceEnabled(modules)) return
  const config = parsedConfigOf(modules, AUTHZ_MODULE)
  if (config === undefined || !isWritten(config, 'anonymousFields')) return
  const grants = valueOf(config, 'anonymousFields')
  const file = isRecord(grants) ? grants.mediaFile : undefined
  if (!Array.isArray(file) || !anonymousHolds(stringList(valueOf(config, 'anonymous')), 'media.read')) return
  if (stringList(file).includes(ETAG_GRANT)) return
  sink.report({
    code: 'preset/replace-etag-grant',
    message: `preset: media-default has replaceOriginals: true, but the anonymous "mediaFile" grant of module "${AUTHZ_MODULE}" lacks "${ETAG_GRANT}" – the ETag of an original is cut from the answer, so a replaced file is never revalidated; add it to anonymousFields.mediaFile (presetModuleConfig() does)`,
  })
}

/**
 * Reports `refreshImageVariants` running in another lane than `generateImageVariants` while media-default has
 * `replaceOriginals: true`: a replacement would render variants beside the lane that limits them.
 */
export function validateReplaceVariantLane(
  lanes: ReadonlyMap<string, readonly string[]>,
  composed: ReadonlySet<string>,
  sink: PresetSink,
): void {
  if (!composed.has(REFRESH_VARIANTS_PIPELINE) || !composed.has(GENERATE_VARIANTS_PIPELINE)) return
  const laneOf = (name: string): string | undefined => [...lanes].find(([, members]) => members.includes(name))?.[0]
  if (laneOf(REFRESH_VARIANTS_PIPELINE) === laneOf(GENERATE_VARIANTS_PIPELINE)) return
  sink.report({
    code: 'preset/replace-variants-lane',
    pipeline: REFRESH_VARIANTS_PIPELINE,
    message: `preset: module "@michaelthielemann/kestrel-events-queue" must run "${REFRESH_VARIANTS_PIPELINE}" in the lane of "${GENERATE_VARIANTS_PIPELINE}" – both render image variants, and one lane keeps them from rendering side by side (presetModuleConfig() does)`,
  })
}
