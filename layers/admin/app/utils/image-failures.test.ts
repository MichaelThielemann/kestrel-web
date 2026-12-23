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

  it('ends the cause with the sentence that an administrator can fix it where the file is not at fault', () => {
    expect(imageFailureText(echo, 'storage-write-failed', false)).toBe('images.failure.storage-write-failed images.fixAsk')
  })

  const ofTheFile = ['content-mismatch', 'render-failed', 'render-over-memory', 'render-timeout', 'undecodable']

  it('tells an editor how to replace the file where the fault can be in the file, without naming a setting', () => {
    expect(specific.filter((code) => imageFailureKeys(code).editorFix !== undefined).sort()).toEqual(ofTheFile)
    for (const texts of catalogs) expect(ofTheFile.filter((code) => (texts.get(imageFailureKeys(code).editorFix ?? '') ?? '`').includes('`'))).toEqual([])
    expect(imageFailureText(echo, 'undecodable', false)).toBe('images.failure.undecodable images.fixEditor.undecodable')
  })

  it.each(['render-over-memory', 'render-timeout', 'undecodable'])('asks for a restart where the fix of %s is a setting', (code) => {
    expect(new Map(Object.entries(en)).get(imageFailureKeys(code).fix ?? '')).toContain('restart the server')
    expect(new Map(Object.entries(de)).get(imageFailureKeys(code).fix ?? '')).toContain('starten Sie den Server neu')
  })

  it('asks for no retry where the file has to be replaced', () => {
    expect(en['images.fix.render-failed']).not.toMatch(/retry/i)
    expect(de['images.fix.render-failed']).not.toMatch(/versuch/i)
  })

  it('words the unknown cause without repeating that nothing was generated', () => {
    expect([en['images.failureGeneric'], de['images.failureGeneric']]).toEqual(['Cause unknown.', 'Ursache unbekannt.'])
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
