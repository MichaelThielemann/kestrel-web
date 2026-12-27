import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { StaleStatus } from '#kestrel-admin/types/api'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import {
  exportAnnouncement,
  exportLines,
  exportStatusPill,
  codeSegments,
  exportsRecordedSince,
  fileNameSegments,
  robotsPolicyLine,
  type ExportOutcome,
} from './export-messages'
import { holdSystemManager } from './reason-text'

function tFor(catalog: Record<string, string>) {
  return (key: string, params: Record<string, unknown> = {}) =>
    (catalog[key] ?? key).replace(/\{(\w+)\}/g, (match: string, name: string) =>
      params[name] != null ? String(params[name]) : match,
    )
}

const format = { time: (ms: number) => `<${ms}>`, list: (items: readonly string[]) => items.join(' + ') }
const all = { sitemap: true, robots: true, llmsFull: true, search: false, data: false }
const noLlmsFull = { ...all, llmsFull: false }

function exports(over: Partial<StaleStatus['exports']> = {}): StaleStatus['exports'] {
  return { indexes: null, llmsFull: null, search: null, data: null, ...over }
}

beforeEach(() => holdSystemManager(true))
afterEach(() => holdSystemManager(false))

describe('exportLines', () => {
  it('leaves llms-full.txt out while llms.full is off, whatever its last recorded outcome says', () => {
    const lines = exportLines(
      tFor(en),
      exports({
        indexes: { at: 5, entries: 2, error: null, skipped: false },
        llmsFull: { at: 1, entries: 0, error: 'blobstore unavailable', skipped: false },
      }),
      format,
      noLlmsFull,
    )
    expect(lines.map((line) => line.id)).toEqual(['indexes'])
  })

  it('gives one line for the index files and one for llms-full.txt, each saying no export was recorded yet', () => {
    expect(exportLines(tFor(en), exports(), format, all)).toEqual([
      {
        id: 'indexes',
        name: 'sitemap.xml + robots.txt + llms.txt',
        tone: 'none',
        icon: 'info',
        text: 'No export recorded yet.',
        error: null,
        hint: null,
      },
      {
        id: 'llmsFull',
        name: 'llms-full.txt',
        tone: 'none',
        icon: 'info',
        text: 'No export recorded yet.',
        error: null,
        hint: null,
      },
    ])
  })

  it('words a written export with its time and entries, in the singular for one entry', () => {
    const lines = exportLines(
      tFor(en),
      exports({
        indexes: { at: 5, entries: 12, error: null, skipped: false },
        llmsFull: { at: 7, entries: 1, error: null, skipped: false },
      }),
      format,
      all,
    )
    expect(lines.map((line) => [line.tone, line.icon, line.text, line.error])).toEqual([
      ['current', 'check', 'Exported at <5>, 12\u00a0entries.', null],
      ['current', 'check', 'Exported at <7>, 1\u00a0entry.', null],
    ])
  })

  it('words a failed export with its time and keeps the error apart', () => {
    const [line] = exportLines(
      tFor(en),
      exports({ indexes: { at: 9, entries: 0, error: 'blobstore unavailable', skipped: false } }),
      format,
      all,
    )
    expect(line).toMatchObject({
      tone: 'failed',
      icon: 'circle-x',
      text: 'Export failed at <9>:',
      cause: en['reason.seeServerMessage'],
      error: 'blobstore unavailable',
    })
  })

  it('words a skipped export with its time and which files were kept: robots.txt is written on a skip, llms-full.txt is not', () => {
    const [indexes, llmsFull] = exportLines(
      tFor(en),
      exports({
        indexes: { at: 3, entries: 0, error: null, skipped: true },
        llmsFull: { at: 4, entries: 0, error: null, skipped: true },
      }),
      format,
      all,
    )
    expect(indexes).toMatchObject({
      tone: 'skipped',
      icon: 'clock',
      text: 'Skipped at <3>: published pages have no rendered output yet, so sitemap.xml + llms.txt were left as they are. robots.txt was written.',
      error: null,
    })
    expect(llmsFull).toMatchObject({
      tone: 'skipped',
      icon: 'clock',
      text: 'Skipped at <4>: published pages have no rendered output yet, so llms-full.txt was left as it is.',
      error: null,
    })
  })

  it('names only the index files the site writes and claims no robots.txt on a skip while robots is off', () => {
    const files = { sitemap: false, robots: false, llmsFull: false, search: false, data: false }
    const [line] = exportLines(
      tFor(en),
      exports({ indexes: { at: 3, entries: 0, error: null, skipped: true } }),
      format,
      files,
    )
    expect(line).toMatchObject({
      name: 'llms.txt',
      text: 'Skipped at <3>: published pages have no rendered output yet, so llms.txt was left as it is.',
    })
    const [robotsOff] = exportLines(
      tFor(en),
      exports({ indexes: { at: 3, entries: 0, error: null, skipped: true } }),
      format,
      { ...files, sitemap: true },
    )
    expect(robotsOff).toMatchObject({
      name: 'sitemap.xml + llms.txt',
      text: 'Skipped at <3>: published pages have no rendered output yet, so sitemap.xml + llms.txt were left as they are.',
    })
    const [noSitemap] = exportLines(
      tFor(en),
      exports({ indexes: { at: 3, entries: 0, error: null, skipped: true } }),
      format,
      { ...files, robots: true },
    )
    expect(noSitemap).toMatchObject({
      name: 'robots.txt + llms.txt',
      text: 'Skipped at <3>: published pages have no rendered output yet, so llms.txt was left as it is. robots.txt was written.',
    })
  })

  it('adds a line for the search index only while the site writes it, in every state', () => {
    const searching = { ...noLlmsFull, search: true }
    const of = (search: StaleStatus['exports']['search'], catalog = en) =>
      exportLines(tFor(catalog), exports({ search }), format, searching)[1]
    expect(
      exportLines(
        tFor(en),
        exports({ search: { at: 1, entries: 2, error: null, skipped: false } }),
        format,
        noLlmsFull,
      ),
    ).toHaveLength(1)
    expect(of(null)).toEqual({
      id: 'search',
      name: 'Search index',
      tone: 'none',
      icon: 'info',
      text: 'No export recorded yet.',
      error: null,
      hint: null,
    })
    expect(of({ at: 5, entries: 12, error: null, skipped: false })).toMatchObject({
      tone: 'current',
      text: 'Exported at <5>, 12\u00a0entries.',
    })
    expect(of({ at: 6, entries: 0, error: 'blobstore unavailable', skipped: false })).toMatchObject({
      tone: 'failed',
      text: 'Export failed at <6>:',
      error: 'blobstore unavailable',
    })
    expect(of({ at: 7, entries: 0, error: null, skipped: true })).toMatchObject({
      tone: 'skipped',
      text: 'Skipped at <7>: published pages have no rendered output yet, so the search index was left as it is.',
    })
    expect(of(null, de)).toMatchObject({ name: 'Suchindex' })
    expect(of({ at: 7, entries: 0, error: null, skipped: true }, de)).toMatchObject({
      text: 'Am <7> übersprungen: Veröffentlichte Seiten haben noch keine gerenderte Ausgabe, der Suchindex bleibt unverändert.',
    })
  })

  it('adds one line for the data files of all collections only while the site writes any', () => {
    const publishing = { ...noLlmsFull, data: true }
    const of = (data: StaleStatus['exports']['data'], catalog = en) =>
      exportLines(tFor(catalog), exports({ data }), format, publishing)[1]
    expect(
      exportLines(tFor(en), exports({ data: { at: 1, entries: 2, error: null, skipped: false } }), format, noLlmsFull),
    ).toHaveLength(1)
    expect(of(null)).toEqual({
      id: 'data',
      name: 'Data files of the collections',
      tone: 'none',
      icon: 'info',
      text: 'No export recorded yet.',
      error: null,
      hint: null,
    })
    expect(of({ at: 5, entries: 12, error: null, skipped: false })).toMatchObject({
      tone: 'current',
      text: 'Exported at <5>, 12\u00a0entries.',
    })
    expect(of({ at: 6, entries: 0, error: 'team: blobstore unavailable', skipped: false })).toMatchObject({
      tone: 'failed',
      text: 'Export failed at <6>:',
      error: 'team: blobstore unavailable',
      hint: 'The site shows the last successful export; without one the entries are missing. Retried automatically.',
    })
    expect(of({ at: 6, entries: 0, error: 'team: blobstore unavailable', skipped: false }, de)).toMatchObject({
      name: 'Datendateien der Sammlungen',
      hint: 'Die Website zeigt den letzten erfolgreichen Export; ohne ihn fehlen die Einträge. Neuer Versuch automatisch.',
    })
  })

  it('says under a failure that it is retried, and what visitors find only for the search', () => {
    const failure = { at: 9, entries: 0, error: 'EACCES: sitemap.xml', skipped: false }
    const failed = exports({ indexes: failure, llmsFull: failure, search: failure })
    const hints = (catalog: Record<string, string>) =>
      exportLines(tFor(catalog), failed, format, { ...all, search: true }).map((line) => line.hint)
    expect(hints(en)).toEqual([
      'Retried automatically.',
      'Retried automatically.',
      'Search shows the last successful export; without one it is not available. Retried automatically.',
    ])
    expect(hints(de)).toEqual([
      'Neuer Versuch automatisch.',
      'Neuer Versuch automatisch.',
      'Die Suche zeigt den letzten erfolgreichen Export; ohne ihn ist sie nicht verfügbar. Neuer Versuch automatisch.',
    ])
    const written = exports({ indexes: { at: 9, entries: 1, error: null, skipped: false } })
    expect(exportLines(tFor(en), written, format, all)[0]?.hint).toBeNull()
  })

  it('names the pages llms-full.txt holds without their text, why and what to do, and how many more there are', () => {
    const rows = [{ key: 'pages/a/', path: '/a', to: '/admin/pages/a' }]
    const of = (withoutText: number, listed = rows) =>
      exportLines(
        tFor(en),
        exports({ llmsFull: { at: 7, entries: 40, error: null, skipped: false, withoutText } }),
        format,
        all,
        listed,
      )[1]
    expect(of(3)).toMatchObject({
      tone: 'warning',
      icon: 'triangle-alert',
      text: 'Exported at <7>, 40\u00a0entries. 3 pages are in it without their text.',
      error: null,
      cause: en['delivery.withoutTextCause'],
      fix: en['delivery.withoutTextFix'],
      pages: { rows, more: 2 },
    })
    expect(of(1)).toMatchObject({
      text: 'Exported at <7>, 40\u00a0entries. 1 page is in it without its text.',
      pages: { rows, more: 0 },
    })
    expect(of(2, [])?.pages).toEqual({ rows: [], more: 0 })
    expect(of(0)).toEqual({
      id: 'llmsFull',
      name: 'llms-full.txt',
      tone: 'current',
      icon: 'check',
      text: 'Exported at <7>, 40\u00a0entries.',
      error: null,
      hint: null,
    })
  })

  it('says of a file that lacks a text that it is incomplete, unless an export failed or was skipped', () => {
    const ok = { at: 1, entries: 2, error: null, skipped: false }
    const pill = (indexes: StaleStatus['exports']['indexes']) =>
      exportStatusPill(
        tFor(en),
        exportLines(tFor(en), exports({ indexes, llmsFull: { ...ok, withoutText: 1 } }), format, all),
      )
    expect(pill(ok)).toEqual({ variant: 'warning', text: 'Incomplete' })
    expect(pill({ ...ok, skipped: true })?.text).toBe(en['delivery.statusSkipped'])
    expect(pill({ ...ok, error: 'x' })?.variant).toBe('danger')
  })

  it('says the files are written only when every one of them was', () => {
    const ok = { at: 1, entries: 2, error: null, skipped: false }
    const pill = (over: Partial<StaleStatus['exports']>, files = { ...all, search: true }) =>
      exportStatusPill(tFor(en), exportLines(tFor(en), exports(over), format, files))
    expect(pill({ indexes: ok, llmsFull: ok, search: ok })?.variant).toBe('success')
    expect(pill({ indexes: ok, llmsFull: ok })).toBeNull()
    expect(pill({ indexes: ok, search: ok })).toBeNull()
    expect(pill({ indexes: ok, llmsFull: ok, search: { ...ok, error: 'x' } })?.variant).toBe('danger')
    expect(pill({ indexes: ok }, noLlmsFull)?.variant).toBe('success')
  })

  it('has every sentence in German', () => {
    const lines = exportLines(
      tFor(de),
      exports({
        indexes: { at: 1, entries: 2, error: null, skipped: false },
        llmsFull: { at: 4, entries: 0, error: 'kaputt', skipped: false },
      }),
      format,
      all,
    )
    expect(lines.map((line) => [line.name, line.text])).toEqual([
      ['sitemap.xml + robots.txt + llms.txt', 'Exportiert am <1>, 2\u00a0Einträge.'],
      ['llms-full.txt', 'Export am <4> fehlgeschlagen:'],
    ])
    expect(
      exportLines(tFor(de), exports({ indexes: { at: 1, entries: 1, error: null, skipped: false } }), format, all)[0]
        ?.text,
    ).toBe('Exportiert am <1>, 1\u00a0Eintrag.')
    const skipped = exportLines(
      tFor(de),
      exports({
        indexes: { at: 1, entries: 0, error: null, skipped: true },
        llmsFull: { at: 2, entries: 0, error: null, skipped: true },
      }),
      format,
      all,
    )
    expect(skipped.map((line) => line.text)).toEqual([
      'Am <1> übersprungen: Veröffentlichte Seiten haben noch keine gerenderte Ausgabe, sitemap.xml + llms.txt bleiben unverändert. robots.txt wurde geschrieben.',
      'Am <2> übersprungen: Veröffentlichte Seiten haben noch keine gerenderte Ausgabe, llms-full.txt bleibt unverändert.',
    ])
    expect(exportLines(tFor(de), exports(), format, all)[0]?.text).toBe('Noch kein Export aufgezeichnet.')
  })
})

describe('exportAnnouncement', () => {
  const ok = (at: number) => ({ at, entries: 2, error: null, skipped: false })

  it("reads out an export recorded since the last load that failed or was skipped, in the row's words", () => {
    const next = exports({
      indexes: { at: 9, entries: 0, error: 'EACCES: sitemap.xml', skipped: false },
      llmsFull: { at: 9, entries: 0, error: null, skipped: true },
    })
    expect(exportAnnouncement(tFor(en), exports({ indexes: ok(1), llmsFull: ok(1) }), next, format, all)).toBe(
      'sitemap.xml + robots.txt + llms.txt: Export failed at <9>: EACCES: sitemap.xml llms-full.txt: Skipped at <9>: published pages have no rendered output yet, so llms-full.txt was left as it is.',
    )
  })

  it('stays quiet on the first load, for an outcome it already read out, for a written export and for llms-full.txt while llms.full is off', () => {
    const failed = exports({
      indexes: { at: 9, entries: 0, error: 'EACCES', skipped: false },
      llmsFull: { at: 9, entries: 0, error: 'EACCES', skipped: false },
    })
    expect(exportAnnouncement(tFor(en), null, failed, format, all)).toBeNull()
    expect(exportAnnouncement(tFor(en), failed, failed, format, all)).toBeNull()
    expect(
      exportAnnouncement(tFor(en), exports(), exports({ indexes: ok(3), llmsFull: ok(3) }), format, all),
    ).toBeNull()
    expect(exportAnnouncement(tFor(en), exports({ indexes: failed.indexes }), failed, format, noLlmsFull)).toBeNull()
  })

  it('stays quiet for a newer failure with the same error or a newer skip, and reads out a changed error or a switch between failed and skipped', () => {
    const failedAt = (at: number, error = 'EACCES: llms-full.txt') =>
      exports({ llmsFull: { at, entries: 0, error, skipped: false } })
    const skippedAt = (at: number) => exports({ llmsFull: { at, entries: 0, error: null, skipped: true } })
    expect(exportAnnouncement(tFor(en), failedAt(1), failedAt(2), format, all)).toBeNull()
    expect(exportAnnouncement(tFor(en), skippedAt(1), skippedAt(2), format, all)).toBeNull()
    expect(exportAnnouncement(tFor(en), failedAt(1), failedAt(2, 'ENOSPC: llms-full.txt'), format, all)).toBe(
      'llms-full.txt: Export failed at <2>: ENOSPC: llms-full.txt',
    )
    expect(exportAnnouncement(tFor(en), failedAt(1), skippedAt(2), format, all)).toMatch(
      /^llms-full\.txt: Skipped at <2>/,
    )
    expect(exportAnnouncement(tFor(en), skippedAt(1), failedAt(2), format, all)).toBe(
      'llms-full.txt: Export failed at <2>: EACCES: llms-full.txt',
    )
    expect(exportAnnouncement(tFor(en), exports({ llmsFull: ok(1) }), failedAt(2), format, all)).toBe(
      'llms-full.txt: Export failed at <2>: EACCES: llms-full.txt',
    )
  })

  it('reads out the first outcome recorded since a wait began even when it repeats the failure or skip before it, and stays quiet for later repeats in that wait', () => {
    const failedAt = (at: number) =>
      exports({ indexes: ok(1), llmsFull: { at, entries: 0, error: 'EACCES: llms-full.txt', skipped: false } })
    const skippedAt = (at: number) =>
      exports({ indexes: ok(1), llmsFull: { at, entries: 0, error: null, skipped: true } })
    expect(exportAnnouncement(tFor(en), failedAt(1), failedAt(9), format, all, failedAt(1))).toBe(
      'llms-full.txt: Export failed at <9>: EACCES: llms-full.txt',
    )
    expect(exportAnnouncement(tFor(en), skippedAt(1), skippedAt(9), format, all, skippedAt(1))).toMatch(
      /^llms-full\.txt: Skipped at <9>/,
    )
    expect(exportAnnouncement(tFor(en), failedAt(9), failedAt(11), format, all, failedAt(1))).toBeNull()
    expect(exportAnnouncement(tFor(en), failedAt(1), failedAt(1), format, all, failedAt(1))).toBeNull()
    expect(exportAnnouncement(tFor(en), null, failedAt(9), format, all, failedAt(1))).toBeNull()
  })
})

describe('exportsRecordedSince', () => {
  const ok = (at: number) => ({ at, entries: 2, error: null, skipped: false })

  it('waits for each named export to record an outcome later than the one it started from', () => {
    const since = exports({ indexes: ok(1), llmsFull: ok(1) })
    expect(exportsRecordedSince(since, exports({ indexes: ok(4), llmsFull: ok(1) }), ['indexes', 'llmsFull'])).toBe(
      false,
    )
    expect(
      exportsRecordedSince(
        since,
        exports({ indexes: ok(4), llmsFull: { at: 8, entries: 0, error: 'EACCES', skipped: false } }),
        ['indexes', 'llmsFull'],
      ),
    ).toBe(true)
    expect(exportsRecordedSince(since, exports({ indexes: ok(4), llmsFull: ok(1) }), ['indexes'])).toBe(true)
    expect(exportsRecordedSince(since, exports({ indexes: ok(1), llmsFull: ok(5) }), ['llmsFull'])).toBe(true)
    expect(exportsRecordedSince(exports(), exports({ indexes: ok(4) }), ['indexes'])).toBe(true)
    expect(exportsRecordedSince(exports(), exports(), ['indexes'])).toBe(false)
  })
})

describe('robotsPolicyLine', () => {
  it('words every source of an allow and a disallow policy, in English and German', () => {
    for (const [catalog, lines] of [
      [en, tFor(en)],
      [de, tFor(de)],
    ] as const) {
      for (const policy of ['allow', 'disallow'] as const) {
        for (const source of ['config', 'env', 'default'] as const) {
          const line = robotsPolicyLine(lines, { policy, source })
          expect(line.name).toBe(catalog['delivery.robotsPolicyName'])
          expect(line.text).not.toMatch(/delivery\./)
          expect(line.hint === null ? true : line.hint.includes('`robots.policy`')).toBe(true)
        }
      }
    }
  })

  it('warns only for a default that lets crawlers in', () => {
    const t = tFor(en)
    expect(robotsPolicyLine(t, { policy: 'allow', source: 'default' })).toMatchObject({
      tone: 'warning',
      icon: 'triangle-alert',
      hint: en['delivery.robotsPolicyHint'],
    })
    for (const robots of [
      { policy: 'disallow', source: 'default' },
      { policy: 'allow', source: 'config' },
      { policy: 'allow', source: 'env' },
      { policy: 'disallow', source: 'env' },
    ] as const) {
      expect(robotsPolicyLine(t, robots)).toMatchObject({ tone: 'none', hint: null })
    }
  })
})

describe('codeSegments', () => {
  it('marks what lies between backticks as code and drops empty pieces', () => {
    expect(codeSegments('Set `a` or `b`.')).toEqual([
      { text: 'Set ', code: false },
      { text: 'a', code: true },
      { text: ' or ', code: false },
      { text: 'b', code: true },
      { text: '.', code: false },
    ])
    expect(codeSegments('`a`')).toEqual([{ text: 'a', code: true }])
    expect(codeSegments('plain')).toEqual([{ text: 'plain', code: false }])
  })

  it('marks only the file names of a line name as code', () => {
    expect(fileNameSegments('sitemap.xml, robots.txt und llms-full.txt')).toEqual([
      { text: 'sitemap.xml', code: true },
      { text: ', ', code: false },
      { text: 'robots.txt', code: true },
      { text: ' und ', code: false },
      { text: 'llms-full.txt', code: true },
    ])
    expect(fileNameSegments('robots.txt-Policy')).toEqual([
      { text: 'robots.txt', code: true },
      { text: '-Policy', code: false },
    ])
  })
})

describe('an export that failed for a reason of the storage', () => {
  const failed = exports({
    indexes: { at: 5, entries: 0, error: 'blobstore/s3: put "k" failed', reason: 'storage-full', skipped: false },
  })

  it('says the cause in words and keeps the text of the server from who may not manage the system', () => {
    holdSystemManager(false)
    const [line] = exportLines(tFor(en), failed, format, all)

    expect(line).toMatchObject({
      cause: en['reason.storage.storage-full'],
      fix: en['reason.askAdministrator'],
      error: null,
    })
  })
  it('reads the known cause out, not the text of the server', () => {
    expect(exportAnnouncement(tFor(en), exports(), failed, format, all)).toContain(en['reason.storage.storage-full'])
    expect(exportAnnouncement(tFor(en), exports(), failed, format, all)).not.toContain('blobstore/s3')
  })
})

describe('a failed export of the search index or the data files', () => {
  const writing = { ...noLlmsFull, search: true, data: true }
  const failure = (reason?: ExportOutcome['reason']): ExportOutcome => ({
    at: 5,
    entries: 0,
    error: 'blobstore/s3: put "k" failed',
    skipped: false,
    ...(reason === undefined ? {} : { reason }),
  })
  const lines = (reason?: ExportOutcome['reason'], catalog = en) =>
    exportLines(tFor(catalog), exports({ search: failure(reason), data: failure(reason) }), format, writing).slice(1)

  it('says the cause and the fix in words, in English and German, beside what visitors find', () => {
    for (const catalog of [en, de]) {
      for (const line of lines('storage-full', catalog)) {
        expect(line).toMatchObject({
          cause: catalog['reason.storage.storage-full'],
          error: 'blobstore/s3: put "k" failed',
        })
        expect(line.fix).toBeTruthy()
        expect(line.hint).toBeTruthy()
      }
    }
  })

  it('keeps the text of the server from who may not manage the system', () => {
    holdSystemManager(false)
    for (const line of lines('storage-full'))
      expect(line).toMatchObject({
        cause: en['reason.storage.storage-full'],
        fix: en['reason.askAdministrator'],
        error: null,
      })
    for (const line of lines())
      expect(line).toMatchObject({ cause: en['reason.unknownCause'], fix: en['reason.details.editor'], error: null })
  })

  it('reads out the cause, not the text of the server', () => {
    const said = exportAnnouncement(tFor(en), exports(), exports({ data: failure('storage-full') }), format, writing)
    expect(said).toBe(`Data files of the collections: Export failed at <5>: ${en['reason.storage.storage-full']}`)
  })
})

describe('a failed export without a known reason', () => {
  const failed = exports({ indexes: { at: 9, entries: 0, error: 'blobstore unavailable', skipped: false } })

  it('keeps the text of the server from who may not manage the system', () => {
    holdSystemManager(false)
    const [line] = exportLines(tFor(en), failed, format, all)
    expect(line).toMatchObject({ cause: en['reason.unknownCause'], fix: en['reason.details.editor'], error: null })
  })

  it('folds it under a cause that claims nothing for who may', () => {
    const [line] = exportLines(tFor(en), failed, format, all)
    expect(line).toMatchObject({
      cause: 'The server names no known reason. The server log has the details.',
      error: 'blobstore unavailable',
    })
  })
})
