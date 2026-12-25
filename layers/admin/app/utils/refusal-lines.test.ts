import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { refusalLines } from './refusal-lines'

const t = catalogTranslate('de')
const lines = (path: string, step?: string) => refusalLines(t, { problems: [{ path, message: 'must be string' }] }, { lang: 'de', ...(step === undefined ? {} : { step }) }).lines

describe('refusalLines for a path that starts with a position', () => {
  it('speaks of a block where the refusing step checks the blocks field', () => {
    expect(lines('/0/type', 'validate.check:pages.body')).toEqual(['Blöcke, Block 1, Type: Dieses Feld ist erforderlich.'])
    expect(lines('/1', 'validate.check:pages.body')).toEqual(['Blöcke, Block 2: Dieses Feld ist erforderlich.'])
  })

  it('speaks of a row of the field the step checks for any other list', () => {
    expect(lines('/0/href', 'validate.check:pages.links')).toEqual(['Links, Zeile 1, Href: Dieses Feld ist erforderlich.'])
    expect(lines('/2/from', 'validate.check:redirects.rules')).toEqual(['Rules, Zeile 3, From: Dieses Feld ist erforderlich.'])
  })

  it('reads the field of a step with an argument', () => {
    expect(lines('/0/type', 'validate.check:pages.body?origin=trash')).toEqual(['Blöcke, Block 1, Type: Dieses Feld ist erforderlich.'])
    expect(lines('/0/href', 'validate.check:pages.links?origin=trash')).toEqual(['Links, Zeile 1, Href: Dieses Feld ist erforderlich.'])
  })

  it('names the row alone where no step says which field was checked', () => {
    expect(lines('/0/href')).toEqual(['Zeile 1, Href: Dieses Feld ist erforderlich.'])
  })
})
