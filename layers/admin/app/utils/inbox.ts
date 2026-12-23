export type InboxParam = string | number | boolean

export interface InboxMessage {
  id: string
  type: string
  params: Record<string, InboxParam>
  createdAt: number
  read: boolean
}

export interface InboxPage {
  items: InboxMessage[]
  total: number
  unread: number
}

export interface InboxText {
  text: string
  detail?: string
}

type Translate = (key: string, params?: Record<string, unknown>) => string

/** The most messages the panel asks for; the module serves at most this many per request. */
export const INBOX_PAGE_LIMIT = 100

const COUNT_CAP = 99

/** The count in a counter badge: the number up to 99, then `99+`. */
export function badgeCount(unread: number): string {
  return unread > COUNT_CAP ? `${COUNT_CAP}+` : String(unread)
}

function lookup(t: Translate, key: string): string | undefined {
  const text = t(key)
  return text === key ? undefined : text
}

/**
 * The wording of a stored message in the admin language: `inbox.type.<type>`, narrowed by the job kind where the
 * message carries one, with the parameters filled in. A type the catalogs do not know reads as a generic message.
 */
export function inboxText(t: Translate, message: InboxMessage): InboxText {
  const base = `inbox.type.${message.type}`
  const kind = typeof message.params.kind === 'string' ? message.params.kind : undefined
  const key = (kind === undefined ? undefined : lookup(t, `${base}.${kind}`) === undefined ? undefined : `${base}.${kind}`) ?? (lookup(t, base) === undefined ? undefined : base)
  if (key === undefined) return { text: t('inbox.type.unknown') }
  const failed = message.params.failed
  const detail = typeof failed === 'number' && failed > 0 ? t('inbox.detail.failedEntries', { failed }) : undefined
  return detail === undefined ? { text: t(key, message.params) } : { text: t(key, message.params), detail }
}

/** Where a message leads when it is opened: the page of the thing it reports on, `undefined` for a notice that leads nowhere. */
export function inboxLink(message: InboxMessage): string | undefined {
  return message.type.startsWith('transfer.') ? '/admin/system?tab=transfer' : undefined
}
