import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'

describe.each([
  ['en', en, /reload/i],
  ['de', de, /neu laden/i],
] as const)('%s: after a lost answer', (_, catalog, reload) => {
  const fixes = Object.entries(catalog).filter(
    ([key]) => (key.startsWith('outcome.') && key.endsWith('.fix')) || key === 'workingCopy.applyUnknown.fix',
  )

  it('never advises to reload the page, which would drop unsaved input', () => {
    expect(fixes.filter(([, text]) => reload.test(text))).toEqual([])
  })

  it('leads an upload toast with the file and the field, not with a fragment', () => {
    expect(catalog['field.media.uploadIn']).toMatch(/:$/)
    expect(catalog['field.media.uploadIn'].indexOf('{name}')).toBeLessThan(
      catalog['field.media.uploadIn'].indexOf('{field}'),
    )
  })
})
