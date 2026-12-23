import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { IMAGE_FAILURE_KEYS, imageFailureKeys, imageFailureText } from './image-failures'

const specific = Object.keys(IMAGE_FAILURE_KEYS).filter((code) => code !== 'unknown')
const catalogs = [new Map(Object.entries(en)), new Map(Object.entries(de))]
const echo = (key: string) => key

describe('image failure messages', () => {
  it('covers every code of the API, unknown included', () => {
    expect(Object.keys(IMAGE_FAILURE_KEYS).sort()).toEqual([
      'attempts-exhausted',
      'content-mismatch',
      'empty-render',
      'render-crashed',
      'render-failed',
      'render-over-memory',
      'render-timeout',
      'storage-write-failed',
      'undecodable',
      'unknown',
    ])
  })

  it('gives each code a different cause', () => {
    for (const texts of catalogs) expect(new Set(specific.map((code) => texts.get(imageFailureKeys(code).cause))).size).toBe(specific.length)
  })

  it('has a fix for every code but unknown', () => {
    expect(specific.filter((code) => imageFailureKeys(code).fix === undefined)).toEqual([])
    expect(imageFailureKeys('unknown').fix).toBeUndefined()
  })

  it('keeps setting names out of every cause', () => {
    for (const texts of catalogs) {
      expect(specific.filter((code) => texts.get(imageFailureKeys(code).cause)?.includes('`'))).toEqual([])
    }
  })

  it.each([
    ['render-over-memory', '`isolation.memoryLimitMb`'],
    ['render-timeout', '`renderTimeoutMs`'],
    ['undecodable', '`limitInputPixels`'],
  ])('names the setting that fixes %s in both languages', (code, setting) => {
    for (const texts of catalogs) expect(texts.get(imageFailureKeys(code).fix ?? '')).toContain(setting)
  })

  it('ends the cause with the fix for who may change the system', () => {
    expect(imageFailureText(echo, 'render-over-memory', true)).toBe('images.failure.render-over-memory images.fix.render-over-memory')
  })

  it('ends the cause with the sentence that an administrator can fix it for everybody else', () => {
    expect(imageFailureText(echo, 'render-over-memory', false)).toBe('images.failure.render-over-memory images.fixAsk')
  })

  it.each([true, false])('gives an unknown failure no ending (may change the system: %s)', (canFix) => {
    expect(imageFailureText(echo, 'unknown', canFix)).toBe('images.failureGeneric')
  })

  it.each([
    ['unknown', 'unknown'],
    ['a missing code', undefined],
    ['a null code', null],
    ['a code this admin does not know', 'disk-full'],
    ['a code shaped like an inherited property', 'constructor'],
  ])('reads %s as the generic message', (_name, code) => {
    expect(imageFailureKeys(code)).toEqual({ cause: 'images.failureGeneric' })
  })
})
