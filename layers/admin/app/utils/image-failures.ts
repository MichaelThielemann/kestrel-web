import type { ImagesFailedVariant } from '#kestrel-admin/types/api'

type ImageFailureCode = NonNullable<ImagesFailedVariant['code']>

/** The catalog key of the message of every failure code kestrel reports; `unknown` reads as the generic message. The type makes the list follow the codes of the API. */
export const IMAGE_FAILURE_KEYS: Readonly<Record<ImageFailureCode, string>> = {
  'undecodable': 'images.failure.undecodable',
  'render-timeout': 'images.failure.render-timeout',
  'content-mismatch': 'images.failure.content-mismatch',
  'render-failed': 'images.failure.render-failed',
  'empty-render': 'images.failure.empty-render',
  'storage-write-failed': 'images.failure.storage-write-failed',
  'attempts-exhausted': 'images.failure.attempts-exhausted',
  'unknown': 'images.failureGeneric',
}

const GENERIC = 'images.failureGeneric'

function isFailureCode(code: string): code is ImageFailureCode {
  return Object.hasOwn(IMAGE_FAILURE_KEYS, code)
}

/** The catalog key of the message for a failed variant's code; a missing code, `unknown` and a code this admin does not know read as the generic message. */
export function imageFailureKey(code: string | null | undefined): string {
  return typeof code === 'string' && isFailureCode(code) ? IMAGE_FAILURE_KEYS[code] : GENERIC
}
