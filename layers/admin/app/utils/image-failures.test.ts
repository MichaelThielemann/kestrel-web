import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { IMAGE_FAILURE_KEYS, imageFailureKey } from './image-failures'

const specific = Object.keys(IMAGE_FAILURE_KEYS).filter((code) => code !== 'unknown')

describe('image failure messages', () => {
  it('covers every code of the API, unknown included', () => {
    expect(Object.keys(IMAGE_FAILURE_KEYS).sort()).toEqual([
      'attempts-exhausted',
      'content-mismatch',
      'empty-render',
      'render-failed',
      'render-timeout',
      'storage-write-failed',
      'undecodable',
      'unknown',
    ])
  })

  it.each(specific)('gives the code %s its own message in both catalogs', (code) => {
    const key = imageFailureKey(code)
    expect(key).toBe(`images.failure.${code}`)
    expect(Object.hasOwn(en, key)).toBe(true)
    expect(Object.hasOwn(de, key)).toBe(true)
  })

  it('gives each code a different message', () => {
    const texts = new Map(Object.entries(en))
    expect(new Set(specific.map((code) => texts.get(imageFailureKey(code)))).size).toBe(specific.length)
  })

  it.each([
    ['unknown', 'unknown'],
    ['a missing code', undefined],
    ['a null code', null],
    ['a code this admin does not know', 'disk-full'],
    ['a code shaped like an inherited property', 'constructor'],
  ])('reads %s as the generic message', (_name, code) => {
    expect(imageFailureKey(code)).toBe('images.failureGeneric')
  })
})
