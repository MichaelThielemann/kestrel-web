import { afterEach, describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { DeliveryEntry, StaleStatus } from '#kestrel-admin/types/api'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { deliveryNotes, settledCounts, type FailedOutput } from './delivery-failures'
import { deliveredOnline, givenUpLamp, retryingLamp, type RenderRights } from './delivery-lamp'
import { isOnline } from './delivery-retry'
import { holdSystemManager, reasonText } from './reason-text'
import { renderFailedMessage, renderFailedText } from './render-failure'

const fill =
  (catalog: Readonly<Record<string, string>>) =>
  (key: string, params: Record<string, unknown> = {}) =>
    (catalog[key] ?? key).replace(/\{(\w+)\}/g, (match: string, name: string) =>
      params[name] != null ? String(params[name]) : match,
    )
const t = fill(de)

const LONG = '/eltern/sehr-lange-adresse'
const ASSET = '_nuxt/a-very-long-asset-name.js'
const rights: RenderRights = { retry: true, log: false, step: 'save', publishAll: false }
const entry = (over: Partial<DeliveryEntry> = {}) =>
  boundaryCast<DeliveryEntry>(
    {
      type: 'pages',
      docId: 'p',
      locale: 'de',
      state: 'error',
      path: null,
      failedPath: LONG,
      error: 'name too long',
      reason: 'storage-name-too-long',
      publishedAt: null,
      stale: true,
      staleFailed: true,
      staleError: null,
      staleReason: null,
      ...over,
    },
    'json',
  )
const asset = (over: Partial<DeliveryEntry> = {}) => entry({ failedPath: '/seite', failedAsset: ASSET, ...over })

afterEach(() => holdSystemManager(false))

describe('a name too long for the storage', () => {
  it('is worded without naming an address or a page where no render failed', () => {
    expect(reasonText(t, { step: 'media.upload', details: { reason: 'storage-name-too-long' } })).toEqual({
      message: 'Ein Name oder eine Adresse ist länger, als der Speicher zulässt.',
      fix: 'Name oder Adresse kürzen.',
    })
  })

  it('names the address and leads to its field', () => {
    const lamp = givenUpLamp(t, entry(), {}, rights)

    expect(lamp.cause).toBe(`Die Adresse ${LONG} ist länger, als der Speicher zulässt.`)
    expect(lamp.fix).toBe('Adresse dieser oder einer übergeordneten Seite kürzen.')
    expect(lamp.address).toBe(true)
    expect(lamp.note).toBe(de['editorStatus.live.notOnline'])
    expect(JSON.stringify(lamp)).not.toMatch(/Slug|Pfad/)
  })

  it('gives the message after publishing its fix apart', () => {
    expect(renderFailedMessage(t, entry())).toEqual({
      message: renderFailedText(t, entry()),
      fix: 'Adresse dieser oder einer übergeordneten Seite kürzen.',
    })
    expect(renderFailedMessage(t, entry({ reason: 'render-threw', failedPath: undefined }))).toBe(
      renderFailedText(t, entry({ reason: 'render-threw', failedPath: undefined })),
    )
  })

  it.each([null, 1])('does not count as online without a delivered address, last delivery at %s', (publishedAt) => {
    const failed = entry({ publishedAt })

    expect(deliveredOnline(failed)).toBe(false)
    expect(isOnline(failed)).toBe(false)
    expect(givenUpLamp(t, failed, {}, rights).note).toBe(de['editorStatus.live.notOnline'])
    expect(renderFailedText(t, failed)).not.toContain('bisherige Fassung')
  })

  it('counts as online while a file is served, whatever failed', () => {
    const kept = { ...entry({ path: '/alt', publishedAt: 1 }), keepsPrevious: true as const }

    expect(deliveredOnline(kept)).toBe(true)
    expect(isOnline(kept)).toBe(true)
  })

  it('cuts the middle of a long address out of the message, which keeps both ends', () => {
    const long = `/ueber-uns/${'sehr-lange-adresse-'.repeat(14)}ende`
    const { cause } = givenUpLamp(t, entry({ failedPath: long }), {}, rights)

    expect(cause).toMatch(/Die Adresse \/ueber-uns\/sehr[^ ]*…[^ ]*adresse-ende ist länger/)
    expect(cause).not.toContain(long)
  })

  it.each([
    ['the address', entry],
    ['a file', asset],
  ])('promises no retry that cannot succeed, for %s', (_case, of) => {
    const lamp = retryingLamp(t, of({ staleFailed: false }), {}, rights)

    expect(lamp.detail).toBe(de['editorStatus.live.error'])
  })

  it('keeps the promise of a retry for a cause that may pass', () => {
    expect(retryingLamp(t, entry({ reason: 'storage-busy', staleFailed: false }), {}, rights).detail).toBe(
      de['editorStatus.delivery.retrying'],
    )
  })

  it('sends a person who may not change the page to an administrator', () => {
    const reader: RenderRights = { ...rights, step: 'none' }

    expect(retryingLamp(t, entry({ staleFailed: false }), {}, reader).fix).toBe(de['editorStatus.delivery.askAdmin'])
    expect(givenUpLamp(t, entry(), {}, reader).fix).toBe(de['editorStatus.delivery.askAdmin'])
  })

  it('counts a page whose retries cannot succeed as failed, not as waiting', () => {
    const output = (reason: string, attemptsLeft: number) =>
      boundaryCast<FailedOutput>(
        {
          what: 'render',
          type: 'pages',
          docId: reason,
          locale: 'de',
          path: null,
          error: 'x',
          reason,
          attemptsLeft,
          since: 1,
        },
        'json',
      )
    const status = boundaryCast<StaleStatus>({ stale: 3, failed: 1 }, 'json')

    expect(
      settledCounts(status, [
        output('storage-name-too-long', 2),
        output('storage-name-too-long', 0),
        output('storage-busy', 2),
      ]),
    ).toMatchObject({ stale: 2, failed: 2 })
  })

  it('says where static delivery keeps the previous version and which address failed', () => {
    const kept = { ...entry({ path: '/alt', publishedAt: 1 }), keepsPrevious: true as const }

    expect(retryingLamp(t, { ...kept, staleFailed: false }, {}, rights).note).toBe(
      'In der statischen Auslieferung bleibt die bisherige Fassung unter /alt.',
    )
    expect(givenUpLamp(t, kept, {}, rights).cause).toContain(LONG)
    expect(renderFailedText(t, kept)).toContain('bleibt die bisherige Fassung unter /alt.')
    expect(renderFailedText(t, kept)).toContain(LONG)
  })

  it('says nothing about the previous version when its address may show something else', () => {
    const moved = entry({ path: '/alt', publishedAt: 1 })

    expect(retryingLamp(t, { ...moved, staleFailed: false }, {}, rights)).not.toHaveProperty('note')
    expect(givenUpLamp(t, moved, {}, rights)).not.toHaveProperty('note')
    expect(renderFailedText(t, moved)).not.toContain('Fassung')
    expect(renderFailedText(t, moved)).toContain(LONG)
  })

  it('speaks of a file of the page, without its key and without leading to the address', () => {
    const lamp = givenUpLamp(t, asset(), {}, rights)

    expect(lamp.cause).toBe('Eine Datei der Seite hat einen Namen, der länger ist, als der Speicher zulässt.')
    expect(lamp.fix).toBe(de['reason.askAdministrator'])
    expect(lamp.address).toBeUndefined()
    expect(JSON.stringify(lamp)).not.toContain(ASSET)
    holdSystemManager(true)
    expect(givenUpLamp(t, asset(), {}, rights).fix).toBe('Dateinamen im Code der Website kürzen.')
  })

  const status = boundaryCast<StaleStatus>(
    { failures: { total: 2, retrying: 0, withoutType: 0 }, orphans: null },
    'json',
  )
  const output = (docId: string, over: Partial<FailedOutput> = {}): FailedOutput => ({
    type: 'pages',
    docId,
    locale: '',
    path: null,
    what: 'render',
    error: 'name too long',
    since: 1,
    attemptsLeft: 1,
    reason: 'storage-name-too-long',
    failedPath: `/lang/${docId}`,
    ...over,
  })
  const reader = {
    manages: false,
    canOpen: () => true,
    canWrite: () => true,
    savesCopy: () => false,
    typeLabel: (type: string) => type,
  }

  it('lists the address that failed, also next to the one still online, once per cause', () => {
    const [note, ...others] = deliveryNotes(
      t,
      status,
      [output('a'), { ...output('b', { path: '/alt' }), keepsPrevious: true }],
      reader,
    )

    expect(others).toEqual([])
    expect(note?.cause).toBe(de['reason.longName.address'])
    expect(note?.rows.map((row) => [row.path, row.visitors])).toEqual([
      ['/lang/a', 'Die Seite ist nicht online.'],
      ['/lang/b', 'In der statischen Auslieferung bleibt die bisherige Fassung unter /alt.'],
    ])
  })

  it('claims no previous version in the list when its address may show something else', () => {
    const [note] = deliveryNotes(t, status, [output('a', { path: '/lang/a' }), output('b', { path: '/alt' })], reader)

    expect(note?.visitors).toBeUndefined()
    expect(note?.rows.map((row) => row.visitors)).toEqual(['Die bisherige Fassung bleibt online.', undefined])

    const [covered] = deliveryNotes(
      t,
      status,
      [output('b', { path: '/alt' }), output('a', { path: '/lang/a' })],
      reader,
    )
    expect(covered?.visitors).toBeUndefined()
    expect(covered?.rows.map((row) => row.visitors)).toEqual([undefined, 'Die bisherige Fassung bleibt online.'])
  })

  it.each([
    ['one page without a file', de, 1, null, '1 Seite konnte nicht gerendert werden.', 'Die Seite ist nicht online.'],
    [
      'two pages without a file',
      de,
      2,
      null,
      '2 Seiten konnten nicht gerendert werden.',
      'Die Seiten sind nicht online.',
    ],
    [
      'one page that kept its address',
      de,
      1,
      '/lang/',
      '1 Seite konnte nicht gerendert werden.',
      'Die bisherige Fassung bleibt online.',
    ],
    [
      'two pages that kept their address',
      de,
      2,
      '/lang/',
      '2 Seiten konnten nicht gerendert werden.',
      'Die bisherigen Fassungen bleiben online.',
    ],
    ['one page without a file, in English', en, 1, null, '1 page could not be rendered.', 'The page is not online.'],
    [
      'two pages without a file, in English',
      en,
      2,
      null,
      '2 pages could not be rendered.',
      'The pages are not online.',
    ],
    [
      'one page that kept its address, in English',
      en,
      1,
      '/lang/',
      '1 page could not be rendered.',
      'The previous version stays online.',
    ],
    [
      'two pages that kept their address, in English',
      en,
      2,
      '/lang/',
      '2 pages could not be rendered.',
      'The previous versions stay online.',
    ],
  ])('says once what visitors see of %s', (_what, catalog, pages, kept, text, visitors) => {
    const failed = ['a', 'b'].slice(0, pages).map((id) => output(id, { path: kept === null ? null : `${kept}${id}` }))
    const [note] = deliveryNotes(fill(catalog), status, failed, reader)

    expect(note).toMatchObject({ text, visitors })
    expect(note?.rows.map((row) => row.visitors)).toEqual(failed.map(() => undefined))
  })

  it('names the previous address of each page in a group, also where the shortened addresses read the same', () => {
    const left = (part: string) => `/leistungen-fuer-familien-${part}-in-der-naehe-und-ferne-2026`
    const [note] = deliveryNotes(
      t,
      status,
      ['x', 'y'].map((part) => ({ ...output(part, { path: left(part) }), keepsPrevious: true as const })),
      reader,
    )

    expect(note?.visitors).toBeUndefined()
    const sentences = note?.rows.map((row) => row.visitors) ?? []
    expect(sentences[0]).toContain('bleibt die bisherige Fassung unter /leistungen-fuer-fam')
    expect(sentences).toEqual([sentences[0], sentences[0]])
  })

  it.each(['error', 'live'] as const)(
    'does not count as online while its previous address may show something else, state %s',
    (state) => {
      expect(deliveredOnline(entry({ path: '/alt', publishedAt: 1, state }))).toBe(false)
    },
  )

  it('keeps a failing file of a page apart from a failing address', () => {
    const notes = deliveryNotes(t, status, [output('a'), output('b', { failedAsset: ASSET })], reader)

    expect(notes.map((note) => note.cause)).toEqual([de['reason.longName.address'], de['reason.longName.asset']])
  })

  it('has English texts in the same shape', () => {
    expect(givenUpLamp(fill(en), entry(), {}, rights).cause).toBe(
      `The address ${LONG} is longer than the storage allows.`,
    )
  })
})
