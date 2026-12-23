import type { ImagesFailedVariant } from '#kestrel-admin/types/api'

type ImageFailureCode = NonNullable<ImagesFailedVariant['code']>

/** The catalog keys of a failure: what happened, and what somebody who may change the system does about it. */
export interface ImageFailureKeys {
  cause: string
  fix?: string
}

const keys = (code: ImageFailureCode): ImageFailureKeys => ({ cause: `images.failure.${code}`, fix: `images.fix.${code}` })

const GENERIC: ImageFailureKeys = { cause: 'images.failureGeneric' }

/** The catalog keys of the message of every failure code kestrel reports; `unknown` reads as the generic message. The type makes the list follow the codes of the API. */
export const IMAGE_FAILURE_KEYS: Readonly<Record<ImageFailureCode, ImageFailureKeys>> = {
  'undecodable': keys('undecodable'),
  'render-timeout': keys('render-timeout'),
  'content-mismatch': keys('content-mismatch'),
  'render-crashed': keys('render-crashed'),
  'render-over-memory': keys('render-over-memory'),
  'render-failed': keys('render-failed'),
  'empty-render': keys('empty-render'),
  'storage-write-failed': keys('storage-write-failed'),
  'attempts-exhausted': keys('attempts-exhausted'),
  'unknown': GENERIC,
}

function isFailureCode(code: string): code is ImageFailureCode {
  return Object.hasOwn(IMAGE_FAILURE_KEYS, code)
}

/** The catalog keys for a failed variant's code; a missing code, `unknown` and a code this admin does not know read as the generic message. */
export function imageFailureKeys(code: string | null | undefined): ImageFailureKeys {
  return typeof code === 'string' && isFailureCode(code) ? IMAGE_FAILURE_KEYS[code] : GENERIC
}

/** The message for a failed variant's code: its cause, then the fix for who may change the system, else that an administrator can fix it. */
export function imageFailureText(t: (key: string) => string, code: string | null | undefined, canFix: boolean): string {
  const { cause, fix } = imageFailureKeys(code)
  return fix === undefined ? t(cause) : `${t(cause)} ${t(canFix ? fix : 'images.fixAsk')}`
}
