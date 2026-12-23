import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { translate } from '../i18n/translate'
import { badgeCount, inboxLink, inboxText, type InboxMessage } from './inbox'

const english = (key: string, params?: Record<string, unknown>) => translate(en, en, key, params)
const german = (key: string, params?: Record<string, unknown>) => translate(de, en, key, params)

function message(type: string, params: InboxMessage['params'] = {}): InboxMessage {
  return { id: 'm1', type, params, createdAt: 0, read: false }
}

describe('badgeCount', () => {
  it('shows the number up to 99 and 99+ above', () => {
    expect([1, 99, 100, 250].map(badgeCount)).toEqual(['1', '99', '99+', '99+'])
  })
})

describe('inboxText', () => {
  it('words an account message without naming a person', () => {
    expect(inboxText(english, message('account.passwordSet')).text).toBe('Your password was changed by someone else. If you did not ask for this, contact an administrator.')
    expect(inboxText(english, message('account.secondFactorReset')).text).toBe('Your second factor was reset. If you did not ask for this, contact an administrator.')
    expect(inboxText(german, message('account.updated')).text).toBe('Ihr Konto wurde von jemand anderem geändert. Wenn Sie das nicht veranlasst haben, wenden Sie sich an einen Administrator.')
  })

  it('words a job message by its kind, with the failed entries as a detail', () => {
    expect(inboxText(english, message('transfer.finished', { kind: 'import', jobId: 'j', failed: 0 }))).toEqual({ text: 'Your import has finished.' })
    expect(inboxText(english, message('transfer.finished', { kind: 'export', jobId: 'j', failed: 3 }))).toEqual({ text: 'Your export is ready.', detail: 'Entries that failed: 3' })
    expect(inboxText(german, message('transfer.failed', { kind: 'export', jobId: 'j' }))).toEqual({ text: 'Ihr Export ist fehlgeschlagen.' })
  })

  it('falls back to the type without a kind wording, then to a generic message', () => {
    expect(inboxText(english, message('transfer.failed', { kind: 'archive' })).text).toBe('Your import or export failed.')
    expect(inboxText(english, message('shop.orderPlaced', { n: 1 })).text).toBe('You have a new notification.')
    expect(inboxText(german, message('shop.orderPlaced')).text).toBe('Sie haben eine neue Benachrichtigung.')
  })
})

describe('inboxLink', () => {
  it('leads a job message to the transfer page and an account message nowhere', () => {
    expect(inboxLink(message('transfer.finished'))).toBe('/admin/system?tab=transfer')
    expect(inboxLink(message('transfer.failed'))).toBe('/admin/system?tab=transfer')
    expect(inboxLink(message('account.updated'))).toBeUndefined()
  })
})
