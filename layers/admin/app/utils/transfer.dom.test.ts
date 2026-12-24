import { afterEach, describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { translate } from '../i18n/translate'
import { holdSystemManager } from './reason-text'
import { transferFailureText } from './transfer'

const t = (key: string, params?: Record<string, unknown>) => translate(en, en, key, params)

afterEach(() => holdSystemManager(false))

describe('a transfer limit', () => {
  it('names its setting to who manages the system', () => {
    holdSystemManager(true)

    expect(transferFailureText({ reason: 'limit', limit: 'maxImportEntries' }, t, (area) => area, 'import').fix).toContain('maxImportEntries')
  })
})
