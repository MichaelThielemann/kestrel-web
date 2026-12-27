import type { Block } from './workflow-transitions'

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

/**
 * What the bell shows for a message: `text`, which stands out while the message is unread, `rest`, which goes on from
 * it with its own punctuation, a second line, and what to do about it.
 */
export interface InboxText {
  text: string
  rest?: string
  detail?: string
  fix?: string
}

/** The type of the message to the person who planned a step that was not run. */
export const MISSED_TYPE = 'workflow.missed'

/** The planned step a message of `MISSED_TYPE` reports, as it stood when it was missed. */
export interface MissedStep {
  collection: string
  id: string
  locale: string
  transition: string
  plannedAt: number
  blocked: Block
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
  const key =
    (kind === undefined ? undefined : lookup(t, `${base}.${kind}`) === undefined ? undefined : `${base}.${kind}`) ??
    (lookup(t, base) === undefined ? undefined : base)
  if (key === undefined) return { text: t('inbox.type.unknown') }
  const failed = message.params.failed
  const detail = typeof failed === 'number' && failed > 0 ? t('inbox.detail.failedEntries', { failed }) : undefined
  return detail === undefined ? { text: t(key, message.params) } : { text: t(key, message.params), detail }
}

const REASON_DETAIL = 'blocked.details.'

/** The planned step of `message`; `undefined` for a message of another type, or one that does not name its entry. */
export function missedStepOf(message: InboxMessage): MissedStep | undefined {
  if (message.type !== MISSED_TYPE) return undefined
  const { collection, id, locale, transition, plannedAt, 'blocked.code': code } = message.params
  if (
    typeof collection !== 'string' ||
    typeof id !== 'string' ||
    typeof transition !== 'string' ||
    typeof plannedAt !== 'number'
  )
    return undefined
  const details = Object.fromEntries(
    Object.entries(message.params).flatMap(([name, value]) =>
      name.startsWith(REASON_DETAIL) ? [[name.slice(REASON_DETAIL.length), value]] : [],
    ),
  )
  return {
    collection,
    id,
    locale: typeof locale === 'string' ? locale : '',
    transition,
    plannedAt,
    blocked: { code: typeof code === 'string' ? code : 'invalid', details },
  }
}

/** Where a message leads when it is opened: the page of the thing it reports on, `undefined` for a notice that leads nowhere. */
export function inboxLink(message: InboxMessage): string | undefined {
  return message.type.startsWith('transfer.') ? '/admin/system?tab=transfer' : undefined
}
