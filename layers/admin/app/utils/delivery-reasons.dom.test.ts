import { afterEach, describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { DeliveryEntry, StaleStatus } from '#kestrel-admin/types/api'
import { en } from '../i18n/en'
import { deliveryNotes, type FailedOutput } from './delivery-failures'
import { givenUpLamp, retryingLamp, withdrawalLamp, type RenderRights } from './delivery-lamp'
import { exportLines } from './export-messages'
import { holdSystemManager } from './reason-text'
import { renderFailedText } from './render-failure'

const t = (key: string, params: Record<string, unknown> = {}) =>
  ((en as Readonly<Record<string, string>>)[key] ?? key).replace(/\{(\w+)\}/g, (match: string, name: string) =>
    params[name] != null ? String(params[name]) : match,
  )

const status = boundaryCast<StaleStatus>({ failures: { total: 2, retrying: 0, withoutType: 0 }, orphans: null }, 'json')
const output = (docId: string, over: Partial<FailedOutput> = {}): FailedOutput => ({
  type: 'pages',
  docId,
  locale: '',
  path: `/${docId}`,
  what: 'render',
  error: `boom ${docId}`,
  since: 1,
  attemptsLeft: 1,
  reason: 'render-timeout',
  ...over,
})
const reader = (manages: boolean) => ({
  manages,
  canOpen: () => true,
  canWrite: () => true,
  savesCopy: () => false,
  typeLabel: (type: string) => type,
})
const rights: RenderRights = { retry: false, log: false, step: 'save', publishAll: false }
const entry = (over: Partial<DeliveryEntry>) =>
  boundaryCast<DeliveryEntry>(
    {
      type: 'pages',
      docId: 'p',
      locale: 'en',
      state: 'error',
      path: '/a',
      error: 'x',
      publishedAt: 1,
      stale: false,
      staleFailed: false,
      staleError: null,
      ...over,
    },
    'json',
  )

afterEach(() => holdSystemManager(false))

describe('the reason of a failed delivery', () => {
  it('words a listed failure with cause and fix and keeps the text of the server for who manages the system', () => {
    holdSystemManager(true)
    const [note] = deliveryNotes(t, status, [output('a')], reader(true))

    expect(note).toMatchObject({
      cause: en['reason.delivery.render-timeout'],
      fix: en['reason.delivery.render-timeout.adminFix'],
      server: 'boom a',
    })
  })

  it('tells anybody else the cause once for all its pages, without a setting name or a server text', () => {
    const notes = deliveryNotes(t, status, [output('a'), output('b')], reader(false))

    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({
      cause: en['reason.delivery.render-timeout'],
      fix: en['reason.delivery.render-timeout.fix'],
    })
    expect(notes[0]).not.toHaveProperty('server')
    expect(JSON.stringify(notes)).not.toContain('renderTimeoutSeconds')
  })

  it('words a failed export', () => {
    holdSystemManager(true)
    const exports = {
      indexes: { at: 1, entries: 0, error: 'threw', reason: 'render-threw' as const, skipped: false },
      llmsFull: null,
      search: null,
      data: null,
    }
    const [line] = exportLines(
      t,
      exports,
      { time: String, list: (items) => items.join() },
      { sitemap: true, robots: true, llmsFull: false, search: false, data: false },
    )

    expect(line).toMatchObject({
      cause: en['reason.delivery.render-threw'],
      fix: en['reason.delivery.render-threw.adminFix'],
      error: 'threw',
    })
  })

  it('gives the status of a page the cause and fix of its last failure', () => {
    const failed = entry({
      state: 'live',
      stale: true,
      staleFailed: true,
      staleError: 'full',
      staleReason: 'storage-full',
      reason: 'render-threw',
    })

    expect(givenUpLamp(t, failed, {}, rights)).toMatchObject({
      cause: en['reason.storage.storage-full'],
      fix: en['reason.askAdministrator'],
    })
    expect(retryingLamp(t, { ...failed, staleFailed: false }, {}, rights)).toMatchObject({
      cause: en['reason.storage.storage-full'],
    })
    expect(withdrawalLamp(t, failed, rights)).toMatchObject({ cause: en['reason.storage.storage-full'] })
    expect(givenUpLamp(t, entry({ reason: 'no-path' }), {}, rights)).toMatchObject({
      cause: en['reason.delivery.no-path'],
      fix: en['reason.delivery.no-path.fix'],
    })
  })

  it('leaves the status of a failure without a known cause as it was', () => {
    const lamp = givenUpLamp(t, entry({}), {}, rights)

    expect(lamp).not.toHaveProperty('cause')
    expect(lamp.fix).toBeDefined()
  })

  it('names the cause in the message after a failed render', () => {
    expect(renderFailedText(t, entry({ reason: 'render-unavailable' }))).toContain(
      en['reason.delivery.render-unavailable'],
    )
  })
})

describe('the fix of a lamp', () => {
  const failed = (reason: NonNullable<DeliveryEntry['reason']>, over: Partial<DeliveryEntry> = {}) =>
    entry({ reason, stale: true, staleFailed: true, staleError: 'x', staleReason: reason, ...over })

  it('is left out while a retry is running', () => {
    expect(retryingLamp(t, failed('render-unavailable', { staleFailed: false }), {}, rights).fix).toBeUndefined()
    expect(withdrawalLamp(t, failed('storage-busy', { staleFailed: false }), rights).fix).toBeUndefined()
  })

  it.each(['render-unavailable', 'storage-busy'] as const)(
    'stays the referral for %s for an account that may not render',
    (reason) => {
      holdSystemManager(false)

      expect(givenUpLamp(t, failed(reason), {}, rights).fix).toBe(en['editorStatus.delivery.askAdmin'])
      expect(withdrawalLamp(t, failed(reason), rights).fix).toBe(en['editorStatus.delivery.askAdmin'])
    },
  )

  it('is the one of the cause for an account that may render', () => {
    expect(givenUpLamp(t, failed('render-unavailable'), {}, { ...rights, retry: true, publishAll: true }).fix).toBe(
      en['reason.delivery.render-unavailable.fix'],
    )
  })
})

describe('a cause that rendering again does not repair', () => {
  it.each(['reserved', 'storage-full'] as const)('keeps its fix for %s while a retry is running', (reason) => {
    const retried = entry({ reason, stale: true, staleFailed: false, staleError: 'x', staleReason: reason })

    expect(retryingLamp(t, retried, {}, rights).fix).toBeDefined()
    expect(withdrawalLamp(t, retried, rights).fix).toBeDefined()
  })
})
