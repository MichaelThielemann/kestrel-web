import {
  moduleConfigForStep,
  moduleNameForStep,
  type ConfigEntry,
  type ModulesByUse,
  type StepOwnerLookup,
} from './modules'

export const MEDIA_UPLOAD_STEP = 'media.upload'
export const CREATE_USER_STEP = 'authn.createUser'
/** The shortest password an account module accepts when its config names no `minPasswordLength`. */
export const DEFAULT_MIN_PASSWORD_LENGTH = 12
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024

export interface UploadLimits {
  maxUploadBytes: number | null
  maxBodyBytes: number | undefined
}

export function uploadLimits(
  kestrel: StepOwnerLookup,
  modules: ModulesByUse,
  entries: readonly ConfigEntry[],
): UploadLimits {
  const owner = kestrel.steps.owner(MEDIA_UPLOAD_STEP)
  const config = moduleConfigForStep(modules, entries, owner)
  if (config === undefined) return { maxUploadBytes: null, maxBodyBytes: undefined }
  const maxBytes =
    typeof config === 'object' && config !== null ? (config as { maxBytes?: unknown }).maxBytes : undefined
  if (typeof maxBytes !== 'number') {
    throw new Error(
      `kestrel-web: module "${moduleNameForStep(modules, owner) ?? MEDIA_UPLOAD_STEP}" registers "${MEDIA_UPLOAD_STEP}" but its config has no numeric "maxBytes" — the upload limit cannot be derived`,
    )
  }
  return { maxUploadBytes: maxBytes, maxBodyBytes: maxBytes + MULTIPART_OVERHEAD_BYTES }
}

/** The `maxPixels` of the module registering `media.upload`: the most pixels an uploaded image may have; `null` when no module does or its config sets none. */
export function maxUploadPixels(
  kestrel: StepOwnerLookup,
  modules: ModulesByUse,
  entries: readonly ConfigEntry[],
): number | null {
  const config = moduleConfigForStep(modules, entries, kestrel.steps.owner(MEDIA_UPLOAD_STEP))
  const value =
    typeof config === 'object' && config !== null ? (config as { maxPixels?: unknown }).maxPixels : undefined
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null
}

/** The `minPasswordLength` of the module registering `authn.createUser`; {@link DEFAULT_MIN_PASSWORD_LENGTH} when no module does or its config names none. */
export function minPasswordLength(
  kestrel: StepOwnerLookup,
  modules: ModulesByUse,
  entries: readonly ConfigEntry[],
): number {
  const owner = kestrel.steps.owner(CREATE_USER_STEP)
  const config = moduleConfigForStep(modules, entries, owner)
  const value =
    typeof config === 'object' && config !== null
      ? (config as { minPasswordLength?: unknown }).minPasswordLength
      : undefined
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : DEFAULT_MIN_PASSWORD_LENGTH
}
