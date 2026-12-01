import { describe, expect, it } from 'vitest'
import { resolveRichtextConfig } from './richtext-options'

describe('resolveRichtextConfig', () => {
  it('keeps H1 to H6 and every format without options', () => {
    for (const options of [undefined, null, {}, 'x', 7]) {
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

  it('ignores unknown heading levels and unknown formats', () => {
    const config = resolveRichtextConfig({ headings: [2, 9, 'x'], formats: ['bold', 'sparkle', 3] })
    expect(config.headings).toEqual([2])
    expect([...config.formats]).toEqual(['bold'])
  })

  it('takes a malformed list as absent', () => {
    const config = resolveRichtextConfig({ headings: 'h2', formats: 'bold' })
    expect(config.headings).toHaveLength(6)
    expect(config.formats.size).toBe(14)
  })

  it('offers no format for an empty format list', () => {
    expect(resolveRichtextConfig({ formats: [] }).formats.size).toBe(0)
  })
})
