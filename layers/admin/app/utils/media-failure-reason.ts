type Translate = (key: string, params?: Record<string, unknown>) => string

const MISSING = /\b(missing|not found|no such|does not exist|enoent)\b/i
const UNREADABLE = /\b(read to its end|corrupt|malformed|damaged|unreadable|invalid|decode|unsupported)\b/i
const STORAGE = /\b(read-only|readonly|permission|denied|eacces|erofs|quota|no space|unavailable|timed? ?out|write|written)\b/i

/** The reason a store gave for a file it could not process, in the admin's language: the store's own sentence is English and names no remedy, so it is only classified. */
export function mediaFailureReason(t: Translate, message: string): string {
  if (MISSING.test(message)) return t('media.failureReason.missing')
  if (UNREADABLE.test(message)) return t('media.failureReason.unreadable')
  if (STORAGE.test(message)) return t('media.failureReason.storage')
  return t('media.failureReason.generic')
}
