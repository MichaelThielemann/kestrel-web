import { describe, expect, it } from 'vitest'
import { resolveRichtextConfig } from './richtext-options'

describe('resolveRichtextConfig', () => {
  it('keeps H1 to H6 and every format without options', () => {
    for (const options of [undefined, {}]) {
      const config = resolveRichtextConfig(options)
      expect(config.headings).toEqual([1, 2, 3, 4, 5, 6])
      expect(config.formats.size).toBe(14)
    }
  })

  it('limits the headings to the listed levels in ascending order', () => {
    expect(resolveRichtextConfig({ headings: [4, 2, 3] }).headings).toEqual([2, 3, 4])
  })

  it('offers the paragraph only for an empty heading list', () => {
    expect(resolveRichtextConfig({ headings: [] }).headings).toEqual([])
  })

  it('limits the formats to the listed ones', () => {
    expect([...resolveRichtextConfig({ formats: ['bold', 'link'] }).formats]).toEqual(['bold', 'link'])
  })

  it('offers no format for an empty format list', () => {
    expect(resolveRichtextConfig({ formats: [] }).formats.size).toBe(0)
  })
})
