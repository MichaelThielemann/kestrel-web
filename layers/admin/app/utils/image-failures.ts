import type { ImagesFailedVariant } from '#kestrel-admin/types/api'

type ImageFailureCode = NonNullable<ImagesFailedVariant['code']>

/** The catalog keys of a failure: what happened, and what somebody who may change the system does about it. */
export interface ImageFailureKeys {
  cause: string
  /** The cause in the words for who cannot look into the system, where it differs. */
  editorCause?: string
  fix?: string
  /** What somebody does who may only change the file, where the fault can be in the file. */
  editorFix?: string
}

const keys = (code: ImageFailureCode): ImageFailureKeys => ({
  cause: `images.failure.${code}`,
  fix: `images.fix.${code}`,
})

const causeOnly = (code: ImageFailureCode): ImageFailureKeys => ({
  cause: `images.failure.${code}`,
  editorCause: `images.failureEditor.${code}`,
})

const fileKeys = (code: ImageFailureCode): ImageFailureKeys => ({
  ...keys(code),
  editorFix: `images.fixEditor.${code}`,
})

const GENERIC: ImageFailureKeys = { cause: 'images.failureGeneric' }

/** The catalog keys of the message of every failure code kestrel reports; `unknown` reads as the generic message. The type makes the list follow the codes of the API. */
export const IMAGE_FAILURE_KEYS: Readonly<Record<ImageFailureCode, ImageFailureKeys>> = {
  undecodable: fileKeys('undecodable'),
  'render-timeout': fileKeys('render-timeout'),
  'content-mismatch': fileKeys('content-mismatch'),
  'render-crashed': causeOnly('render-crashed'),
  'render-over-memory': fileKeys('render-over-memory'),
  'render-failed': { ...fileKeys('render-failed'), editorCause: 'images.failureEditor.render-failed' },
  'empty-render': causeOnly('empty-render'),
  'storage-write-failed': keys('storage-write-failed'),
  'attempts-exhausted': causeOnly('attempts-exhausted'),
  unknown: GENERIC,
}

function isFailureCode(code: string): code is ImageFailureCode {
  return Object.hasOwn(IMAGE_FAILURE_KEYS, code)
}

/** The catalog keys for a failed variant's code; a missing code, `unknown` and a code this admin does not know read as the generic message. */
export function imageFailureKeys(code: string | null | undefined): ImageFailureKeys {
  return typeof code === 'string' && isFailureCode(code) ? IMAGE_FAILURE_KEYS[code] : GENERIC
}

/** A failed variant in words: what happened, and apart from it what to do. */
export interface ImageFailureParts {
  message: string
  fix?: string
}

/** The message for a failed variant's code and its fix: for who may change the system the one of the code, where one is likely to help, else what replacing the file solves or that an administrator should be told. */
export function imageFailureParts(
  t: (key: string) => string,
  code: string | null | undefined,
  canFix: boolean,
): ImageFailureParts {
  const { cause, editorCause, fix, editorFix } = imageFailureKeys(code)
  const editorKey = cause === GENERIC.cause ? 'images.fixUpload' : (editorFix ?? 'images.fixAsk')
  const key = canFix ? fix : editorKey
  const said = canFix && cause === GENERIC.cause ? 'reason.seeServerMessage' : cause
  return { message: t(canFix ? said : (editorCause ?? cause)), fix: key === undefined ? undefined : t(key) }
}
