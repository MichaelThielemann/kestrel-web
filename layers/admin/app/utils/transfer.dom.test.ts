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

    expect(transferFailureText({ reason: 'limit', limit: 'maxImportEntries' }, t, (area) => area, 'import').fix).toContain('maxImportEntries')
  })
})

describe('what an administrator is told to do', () => {
  it.each(['attempts', 'route'])('never refers %s to an administrator', (reason) => {
    holdSystemManager(true)

    const { fix } = transferFailureText({ reason }, t, (area) => area, 'export')

    expect(fix).toContain('server log')
    expect(fix).not.toContain('administrator')
  })

  it.each(['maxArchiveBytes', 'maxImportEntries', 'maxParts'])('names the simple way before the setting %s', (limit) => {
    holdSystemManager(true)

    const { fix } = transferFailureText({ reason: 'limit', limit }, t, (area) => area, 'import')

    expect(fix).toContain(t(`transfer.limit.${limit}.fix`).replace(/\.$/, ''))
    expect(fix).toContain(limit)
  })

  it.each(['import', 'export'] as const)('names the %s to start again after a cancel', (kind) => {
    expect(transferRequestText('phase', t, (area) => area, kind, { phase: 'cancelled' }).fix).toContain(kind)
  })
})
