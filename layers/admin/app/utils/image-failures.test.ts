import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { IMAGE_FAILURE_KEYS, imageFailureKeys, imageFailureParts } from './image-failures'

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
    for (const texts of catalogs)
      expect(new Set(specific.map((code) => texts.get(imageFailureKeys(code).cause))).size).toBe(specific.length)
  })

  it('has a fix only where one is likely to help, else the cause says where the details are', () => {
    const without = ['attempts-exhausted', 'empty-render', 'render-crashed']
    expect(specific.filter((code) => imageFailureKeys(code).fix === undefined).sort()).toEqual(without)
    expect(imageFailureKeys('unknown').fix).toBeUndefined()
    for (const code of without) {
      expect(new Map(Object.entries(en)).get(imageFailureKeys(code).cause)).toContain('server log')
      expect(new Map(Object.entries(de)).get(imageFailureKeys(code).cause)).toContain('Server-Protokoll')
    }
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

  it('gives the cause and apart from it the fix for who may change the system', () => {
    expect(imageFailureParts(echo, 'render-over-memory', true)).toEqual({
      message: 'images.failure.render-over-memory',
      fix: 'images.fix.render-over-memory',
    })
    expect(imageFailureParts(echo, 'render-crashed', true)).toEqual({
      message: 'images.failure.render-crashed',
      fix: undefined,
    })
  })

  it('words for everybody else no log and no decoding, and gives an unknown cause a next step', () => {
    for (const [catalog, log] of [
      [catalogs[0], 'server log'],
      [catalogs[1], 'Server-Protokoll'],
    ] as const) {
      const t = (key: string) => catalog?.get(key) ?? key
      for (const code of [...specific, 'unknown']) {
        const { message, fix } = imageFailureParts(t, code, false)
        expect(`${message} ${fix ?? ''}`).not.toContain(log)
        expect(`${message} ${fix ?? ''}`).not.toMatch(/dekodieren|decode|kleinere Datei|smaller file/)
      }
      expect(imageFailureParts(t, 'unknown', false).fix).toBeDefined()
      expect(imageFailureParts(t, 'unknown', true).fix).toBeUndefined()
    }
  })

  it('asks everybody else to tell an administrator where the file is not at fault', () => {
    expect(imageFailureParts(echo, 'storage-write-failed', false)).toEqual({
      message: 'images.failure.storage-write-failed',
      fix: 'images.fixAsk',
    })
  })

  const ofTheFile = ['content-mismatch', 'render-failed', 'render-over-memory', 'render-timeout', 'undecodable']

  it('tells an editor how to replace the file where the fault can be in the file, without naming a setting', () => {
    expect(specific.filter((code) => imageFailureKeys(code).editorFix !== undefined).sort()).toEqual(ofTheFile)
    for (const texts of catalogs)
      expect(
        ofTheFile.filter((code) => (texts.get(imageFailureKeys(code).editorFix ?? '') ?? '`').includes('`')),
      ).toEqual([])
    expect(imageFailureParts(echo, 'undecodable', false)).toEqual({
      message: 'images.failure.undecodable',
      fix: 'images.fixEditor.undecodable',
    })
  })

  it.each(['render-over-memory', 'render-timeout', 'undecodable'])(
    'asks for a restart where the fix of %s is a setting',
    (code) => {
      expect(new Map(Object.entries(en)).get(imageFailureKeys(code).fix ?? '')).toContain('restart the server')
      expect(new Map(Object.entries(de)).get(imageFailureKeys(code).fix ?? '')).toContain('Server neu starten')
    },
  )

  it('asks for no retry where the file has to be replaced', () => {
    expect(en['images.fix.render-failed']).not.toMatch(/retry/i)
    expect(de['images.fix.render-failed']).not.toMatch(/versuch/i)
  })

  it('words the unknown cause without repeating that nothing was generated', () => {
    expect([en['images.failureGeneric'], de['images.failureGeneric']]).toEqual(['Cause unknown.', 'Ursache unbekannt.'])
  })

  it('gives an unknown failure an ending only for who cannot look into the system', () => {
    expect(imageFailureParts(echo, 'unknown', true)).toEqual({ message: 'reason.seeServerMessage', fix: undefined })
    expect(imageFailureParts(echo, 'unknown', false)).toEqual({
      message: 'images.failureGeneric',
      fix: 'images.fixUpload',
    })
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
