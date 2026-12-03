import { describe, expect, it } from 'vitest'
import { slotLabel } from './slot-label'

const block = { slotLabels: { left: { en: 'Left column', de: 'Linke Spalte' }, default: 'Content' } }

describe('slotLabel', () => {
  it('uses the declared label in the requested language', () => {
    expect(slotLabel(block, 'left', 'de')).toBe('Linke Spalte')
    expect(slotLabel(block, 'left', 'en')).toBe('Left column')
  })

  it('lets a declared label name the default slot', () => {
    expect(slotLabel(block, 'default', 'de')).toBe('Content')
  })

  it('falls back to the humanized slot name', () => {
    expect(slotLabel(block, 'right', 'de')).toBe('Right')
    expect(slotLabel(undefined, 'aside-start', 'en')).toBe('Aside start')
  })

  it('names an unlabelled default slot not at all', () => {
    expect(slotLabel({}, 'default', 'de')).toBeNull()
  })
})
