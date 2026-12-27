import { describe, expect, it } from 'vitest'
import type { TransferNote, TransferReportItem } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { CORRECTION_CHANGES } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { de as german } from '../i18n/de'
import { en as english } from '../i18n/en'
import { translate } from '../i18n/translate'
import { correctedEntriesOf, importedCorrections, isCorrectedNote, restoredCorrections } from './reported-corrections'
import { isTransferProblem } from './transfer'

const de = (key: string, params?: Record<string, unknown>) => translate(german, english, key, params)
const schema = {
  fields: {
    title: {
      type: 'text' as const,
      required: false,
      unique: false,
      localized: false,
      label: { en: 'Title', de: 'Titel' },
    },
  },
  blocks: [],
}
const note = (over: object) => boundaryCast<TransferNote>({ document: 'd1', ...over }, 'json')
const corrected = (path: string, changes: string[], over: object = {}) =>
  note({ reason: 'corrected', path, changes, ...over })
const entry = (area: TransferReportItem['area'], notes: TransferNote[], collection: string | null = null) => ({
  area,
  collection,
  notes,
})

describe('importedCorrections', () => {
  it('names the place, the change and the characters of each correction of an entry', () => {
    expect(
      importedCorrections(
        de,
        'de',
        entry('content', [corrected('/title', ['control-characters'], { removed: ['U+0000'] })]),
        schema,
      ),
    ).toEqual({
      message: 'Beim Import angepasst:',
      lines: ['Titel: Nullzeichen entfernt, es lässt sich nicht speichern.'],
    })
    expect(
      importedCorrections(
        de,
        'de',
        entry('users', [corrected('/username', ['edge-white-space']), corrected('/roles/0', ['unicode-form'])]),
        schema,
      )?.lines,
    ).toEqual([
      'Benutzername: Leerzeichen entfernt.',
      'Rollen: Buchstaben in die Standardform gebracht, das Aussehen bleibt gleich.',
    ])
    expect(
      importedCorrections(de, 'de', entry('media', [corrected('/files/0/filename', ['address-form'])]), schema)?.lines,
    ).toEqual(['Dateiname: Zeichen ersetzt, die in Dateinamen nicht erlaubt sind.'])
  })

  it('says of the address of a redirect that its slashes changed', () => {
    const text = { type: 'text' as const, required: false, unique: false, localized: false }
    const fields = { moves: { ...text, type: 'repeater' as const, options: { fields: { from: text, to: text } } } }
    const redirects = entry('content', [corrected('/moves/2/from', ['address-form'])], 'redirects')
    expect(importedCorrections(de, 'de', redirects, { fields, blocks: [] })?.lines?.[0]).toMatch(
      /: Schrägstriche am Rand angepasst\.$/,
    )
  })

  it('says how many there are and how often each change was made when the report names only the first', () => {
    const named = Array.from({ length: 50 }, (_, row) => corrected(`/rows/${row}/title`, ['edge-white-space']))
    const more = note({
      reason: 'corrected-more',
      value: '1200 corrected values',
      written: 'each as stored',
      total: 1200,
      counts: { 'edge-white-space': 1200, 'address-form': 30 },
    })
    const said = importedCorrections(de, 'de', entry('content', [...named, more]), schema)
    expect(said?.lines).toHaveLength(5)
    expect(said?.lines?.slice(-2)).toEqual([
      'und 1197 weitere',
      'Alle zusammen: Leerzeichen 1200-mal, Form der Adresse 30-mal.',
    ])
  })

  it('is no notice for an entry without a correction, and has a word for every change', () => {
    expect(importedCorrections(de, 'de', entry('content', [note({ reason: 'incomplete' })]), schema)).toBeNull()
    for (const change of CORRECTION_CHANGES) expect(de(`corrections.count.${change}`, { n: 2 })).toMatch(/2-mal$/)
  })
})

it('counts a corrected entry as one to know about, not as one that needs attention', () => {
  const item = boundaryCast<TransferReportItem>(
    {
      outcome: 'created',
      check: 'new',
      reason: null,
      notes: [corrected('/title', ['edge-white-space'])],
      problems: {},
    },
    'json',
  )
  expect([item.notes.some(isCorrectedNote), isTransferProblem(item)]).toEqual([true, false])
  expect(isTransferProblem({ ...item, notes: [...item.notes, note({ reason: 'state-not-kept' })] })).toBe(true)
})

describe('the corrections of a restore', () => {
  const detail = {
    corrected: {
      items: [
        {
          id: 't1',
          _corrected: {
            corrections: [{ path: '/title', changes: ['control-characters'], removed: ['U+0000'], locale: 'de' }],
            total: 1,
          },
        },
        {
          id: 't2',
          _corrected: {
            corrections: [{ path: '/title', changes: ['control-characters'], removed: ['U+0000'] }],
            total: 7,
          },
        },
        { id: 't3' },
      ],
      total: 9,
    },
  }

  it('are read from the detail of the job, with how many entries there are', () => {
    const { items, total } = correctedEntriesOf(detail)
    expect([items.map(({ id }) => id), total]).toEqual([['t1', 't2'], 9])
    expect(correctedEntriesOf({ failures: { items: [], total: 0 } })).toEqual({ items: [], total: 0 })
  })

  it('name the entry, the field and the language, and only the field of an entry whose name is not known', () => {
    const said = restoredCorrections(de, 'de', correctedEntriesOf(detail).items, (id) => ({ t1: 'Hafen' })[id], schema)
    expect(said).toEqual({
      message: 'Beim Wiederherstellen angepasst:',
      lines: [
        'Hafen › Titel (DE): Nullzeichen entfernt, es lässt sich nicht speichern.',
        'Titel: Nullzeichen entfernt, es lässt sich nicht speichern.',
        'und 6 weitere',
      ],
    })
    const german = (id: string) => ({
      id,
      corrections: {
        corrections: [{ path: '/title', changes: ['edge-white-space' as const], locale: 'de' }],
        total: 1,
      },
    })
    expect(restoredCorrections(de, 'de', [german('t1'), german('t2')], () => undefined, schema)?.lines).toEqual([
      'Titel (DE, 2 Einträge): Leerzeichen entfernt.',
    ])
    expect(restoredCorrections(de, 'de', [], () => undefined, schema)).toBeNull()
  })

  it('says how many entries a correction stands for where their names are not known', () => {
    const cut = (id: string, path: string) => ({
      id,
      corrections: { corrections: [{ path, changes: ['control-characters' as const], removed: ['U+0000'] }], total: 1 },
    })
    const said = restoredCorrections(
      de,
      'de',
      [cut('t1', '/title'), cut('t2', '/title'), cut('t3', '/title'), cut('t4', '/lead')],
      (id) => ({ t3: 'Hafen' })[id],
      schema,
    )
    expect(said?.lines).toEqual([
      'Titel (2 Einträge): Nullzeichen entfernt, es lässt sich nicht speichern.',
      'Hafen › Titel: Nullzeichen entfernt, es lässt sich nicht speichern.',
      'Lead: Nullzeichen entfernt, es lässt sich nicht speichern.',
    ])
  })
})
