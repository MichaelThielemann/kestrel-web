type Translate = (key: string, params?: Record<string, unknown>) => string

const KEYS: Readonly<Record<string, string>> = {
  missing: 'media.failureReason.missing',
  unreadable: 'media.failureReason.unreadable',
  'copy-write': 'media.failureReason.copyWrite',
}

/** The reason code a store reported for a file it could not process, in the admin's language; a code this admin does not know reads as the generic reason, and the store's own sentence is never shown. */
export function mediaFailureReason(t: Translate, reason: string | undefined): string {
  return t((reason !== undefined && KEYS[reason]) || 'media.failureReason.generic')
}
