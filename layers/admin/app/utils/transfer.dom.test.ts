import { afterEach, describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { translate } from '../i18n/translate'
import { holdSystemManager } from './reason-text'
import { transferFailureText, transferRequestText } from './transfer'

const t = (key: string, params?: Record<string, unknown>) => translate(en, en, key, params)

afterEach(() => holdSystemManager(false))

describe('a transfer limit', () => {
  it('names its setting to who manages the system', () => {
    holdSystemManager(true)

    expect(
      transferFailureText({ reason: 'limit', limit: 'maxImportEntries' }, t, (area) => area, 'import').fix,
    ).toContain('maxImportEntries')
  })
})

describe('what an administrator is told to do', () => {
  it.each(['attempts', 'route'])('never refers %s to an administrator', (reason) => {
    holdSystemManager(true)

    const { fix } = transferFailureText({ reason }, t, (area) => area, 'export')

    expect(fix).toContain('server log')
    expect(fix).not.toContain('administrator')
  })

  it.each(['maxArchiveBytes', 'maxImportEntries', 'maxParts'])(
    'names the simple way before the setting %s',
    (limit) => {
      holdSystemManager(true)

      const { fix } = transferFailureText({ reason: 'limit', limit }, t, (area) => area, 'import')

      expect(fix).toContain(t(`transfer.limit.${limit}.fix`).replace(/\.$/, ''))
      expect(fix).toContain(limit)
    },
  )

  it.each(['import', 'export'] as const)('names the %s to start again after a cancel', (kind) => {
    expect(transferRequestText('phase', t, (area) => area, kind, { phase: 'cancelled' }).fix).toContain(kind)
  })
})

describe('a file over a limit', () => {
  it('names the area and the line of the entry that is too large', () => {
    holdSystemManager(false)

    const { message } = transferFailureText(
      { reason: 'limit', limit: 'maxEntryBytes', member: 'content/pages.jsonl', line: 4 },
      t,
      (area) => `<${area}>`,
      'import',
    )

    expect(message).toBe(t('transfer.limit.maxEntryBytes.line', { area: '<content.pages>', line: 4 }))
  })

  it('names the area alone where no line is given', () => {
    const { message } = transferFailureText(
      { reason: 'limit', limit: 'maxEntryBytes', member: 'media.jsonl' },
      t,
      (area) => `<${area}>`,
      'import',
    )

    expect(message).toBe(t('transfer.limit.maxEntryBytes.area', { area: '<media>' }))
  })

  it('says that the limit of the JSON shape is for the whole file, and to send a ZIP file', () => {
    holdSystemManager(false)

    expect(transferFailureText({ reason: 'limit', limit: 'maxJsonBytes' }, t, (area) => area, 'import')).toEqual({
      message: 'The file is larger than allowed in the JSON format.',
      fix: 'Transfer it as a ZIP file.',
    })
  })

  it('says that reading took too long where an export stopped for it', () => {
    const { message, fix } = transferFailureText(
      { reason: 'read', cause: 'scope-timeout' },
      t,
      (area) => area,
      'export',
    )

    expect(message).toContain('Reading took too long.')
    expect(fix).toBe('Export less at a time.')
  })
})
