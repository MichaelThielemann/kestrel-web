import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { LENGTH_LIMITS } from '@michaelthielemann/kestrel-contracts/helpers/length-limits'
import { correctFileName } from '@michaelthielemann/kestrel-media-default/names'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { isTooLong, lengthCounter, lengthKindOf, tooLongText, type LengthKind } from './length-limits'
import { hasReasonText, reasonText } from './reason-text'

const kinds: { kind: LengthKind; limit: number; stored?: number }[] = [
  { kind: 'username', limit: LENGTH_LIMITS.accountName },
  { kind: 'role', limit: LENGTH_LIMITS.roleName },
  { kind: 'folder', limit: LENGTH_LIMITS.mediaFolder },
  { kind: 'folderInPlace', limit: LENGTH_LIMITS.mediaFolder },
  { kind: 'subfolder', limit: LENGTH_LIMITS.mediaFolder },
  { kind: 'fileName', limit: LENGTH_LIMITS.fileName, stored: 200 },
  { kind: 'tool', limit: LENGTH_LIMITS.aiTool },
  { kind: 'model', limit: LENGTH_LIMITS.aiTool },
  { kind: 'code', limit: LENGTH_LIMITS.oneTimeCode },
]
const t =
  (catalog: Record<string, string>) =>
  (key: string, params: Record<string, unknown> = {}) =>
    (catalog[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]))

describe('the length limits of the server in the admin', () => {
  it.each(kinds)(
    'takes $limit characters of $kind and refuses one more, an emoji counted as one',
    ({ kind, limit, stored = limit }) => {
      expect(isTooLong(kind, 'n'.repeat(limit))).toBe(false)
      expect(isTooLong(kind, '🙂'.repeat(limit))).toBe(false)
      expect(isTooLong(kind, 'n'.repeat(limit + 1))).toBe(true)
      if (stored === limit) expect(lengthCounter(kind, '🙂a')).toBe(`2 / ${limit}`)
      expect(lengthCounter(kind, 'n'.repeat(limit + 1))).toBe(`${limit + 1} / ${limit}`)
    },
  )

  it.each([
    ['', 0],
    ['foto.jpg', 8],
    ['фото.jpg', 12],
    ['会议.jpg', 10],
    ['и\u0306.jpg', 6],
    ['Bär.jpg', 8],
    ['Café.jpg', 8],
    ['🙂 a.jpg', 5],
  ])('counts the room the name %j takes as it is stored', (name, room) => {
    expect(lengthCounter('fileName', name)).toBe(`${room} / 200`)
  })

  it.each([
    ['a', 196],
    ['ф', 98],
    ['é', 196],
    ['会', 65],
    ['\u{20000}', 49],
  ])('goes over the limit with the name the server cuts, for the letter %s', (letter, most) => {
    const over = (name: string) => {
      const [used, limit] = lengthCounter('fileName', name).split(' / ').map(Number)
      return used! > limit!
    }
    const [fits, cut] = [most, most + 1].map((count) => `${letter.repeat(count)}.jpg`)
    expect([over(fits!), correctFileName(fits!).changes.includes('shortened')]).toEqual([false, false])
    expect([over(cut!), correctFileName(cut!).changes.includes('shortened')]).toEqual([true, true])
  })

  it.each(kinds)('says in both languages that $kind is over its limit, and what to do', ({ kind, limit }) => {
    for (const catalog of [de, en]) {
      const { message, fix } = tooLongText(t(catalog), kind)
      expect(message).toContain(` ${limit} `)
      expect(fix).not.toMatch(/tooLong|\{/)
    }
  })

  it.each([
    ['username', 'username'],
    ['roles.0', 'role'],
    ['folder', 'folder'],
    ['path', 'subfolder'],
    ['filename', 'fileName'],
    ['/files/2/filename', 'fileName'],
    ['provenance.tool', 'tool'],
    ['provenance.model', 'model'],
    ['textOrigin.alt.tool', 'tool'],
    ['code', 'code'],
    ['somethingElse', undefined],
  ])('knows what the server means by the field %s', (field, kind) => {
    expect(lengthKindOf(field)).toBe(kind)
  })
})

describe('the refusal too-long of the server', () => {
  it.each(['media.update', 'authn.createUser', 'bulk.start', 'something.else'])(
    'names the field and the limit the server gives, from the step %s',
    (step) => {
      const source = { step, details: { reason: 'too-long', field: 'username', limit: 12 } }
      expect(hasReasonText(source)).toBe(true)
      expect(reasonText(t(de), source)).toEqual({
        message: 'Der Benutzername ist länger als 12 Zeichen.',
        fix: 'Benutzernamen kürzen.',
      })
    },
  )

  it('stays general for a field the admin does not know', () => {
    expect(
      reasonText(t(de), { step: 'media.update', details: { reason: 'too-long', field: 'other', limit: 12 } }),
    ).toEqual({ message: 'Eine Angabe ist länger als 12 Zeichen.', fix: 'Angabe kürzen.' })
  })
})

const app = fileURLToPath(new URL('..', import.meta.url))
const sources = readdirSync(app, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.(vue|ts)$/.test(file) && !/\.test\.ts$|__fixtures__/.test(file))
  .map((file) => ({ file, text: readFileSync(`${app}/${file}`, 'utf8') }))
const LIMITED_FIELDS = [
  'UserNewDialog',
  'UserEditDialog',
  'MediaNewFolderDialog',
  'MediaRenameDialog',
  'MediaDetail',
  'MediaToolField',
  'LoginSecondFactor',
  'LoginSecondFactorSetup',
  'LoginEnrollmentCode',
].map((name) => `components/${name}.vue`)

describe('a limit of the server', () => {
  it.each(LIMITED_FIELDS)('reaches %s from the length helper, and no attribute cuts what is typed', (file) => {
    const text = sources.find((source) => source.file === file)?.text ?? ''
    expect(text).toMatch(/useLengthLimit\(|useLoginCode\(/)
    expect(text).not.toMatch(/maxlength/i)
  })

  it('stands nowhere in the admin as a number of its own', () => {
    expect(sources.filter(({ text }) => /maxlength="\d+"/i.test(text)).map(({ file }) => file)).toEqual([])
    const numbers = [...new Set(kinds.map(({ limit }) => limit))].join('|')
    const counted = new RegExp(`(?:length|textLength\\([^)]*\\))\\s*(?:>=?|<=?)\\s*(?:${numbers})\\b`)
    expect(sources.filter(({ text }) => counted.test(text)).map(({ file }) => file)).toEqual([])
    for (const catalog of [de, en])
      expect(Object.entries(catalog).filter(([key, text]) => key.startsWith('tooLong.') && /\d/.test(text))).toEqual([])
  })
})
