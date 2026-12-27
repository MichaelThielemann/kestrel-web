import { describe, expect, it } from 'vitest'
import { isEventError } from './event-error'

describe('isEventError', () => {
  it.each([
    'native event handler',
    'component event handler',
    'https://vuejs.org/error-reference/#runtime-5',
    'https://vuejs.org/error-reference/#runtime-6',
  ])('is one for %s', (info) => {
    expect(isEventError(info)).toBe(true)
  })

  it.each([
    'setup function',
    'render function',
    'https://vuejs.org/error-reference/#runtime-0',
    'https://vuejs.org/error-reference/#runtime-15',
  ])('is none for %s', (info) => {
    expect(isEventError(info)).toBe(false)
  })
})
