import { describe, expect, it } from 'vitest'
import { de as german } from '../i18n/de'
import { en as english } from '../i18n/en'
import { translate } from '../i18n/translate'
import type { QueueEntry } from './upload-queue'
import { correctFileName } from '@michaelthielemann/kestrel-media-default/names'
import { partsOf } from './display-text'
import { summarizeUploads } from './upload-queue'
import { isShortened, saidName, shortenedText, uploadName } from './upload-names'
import { uploadRunView, uploadStateView } from './upload-state'

const de = (key: string, params?: Record<string, unknown>) => translate(german, english, key, params)
const stored = (filename: string, changes: string[]) => ({
  filename,
  ...(changes.length
    ? { _corrected: { corrections: [{ path: '/files/0/filename', written: filename, changes }], total: 1 } }
    : {}),
})
const done = (filename: string, result?: { filename: string }) => ({
  id: filename,
  status: 'done' as const,
  progress: 100,
  file: { size: 1 },
  filename,
  ...(result ? { result } : {}),
})

const CUT = `${'фото'.repeat(30)}.jpg`
const cut = done(CUT, stored(correctFileName(CUT).value, ['shortened']))
const cutNames = [
  `Ursprünglicher Name: ${saidName(CUT)}`,
  `Gespeicherter Name: ${saidName(`${'фото'.repeat(24)}фо.jpg`)}`,
]

describe('the name of an upload', () => {
  it('is the stored one once the file is stored, with its control characters named', () => {
    expect(uploadName({ filename: 'Mein Foto.jpg' })).toBe('Mein Foto.jpg')
    expect(uploadName({ filename: 'Mein Foto.jpg', result: { filename: 'Mein-Foto.jpg' } })).toBe('Mein-Foto.jpg')
    expect(uploadName({ filename: 'a\u0007b.jpg' })).toBe('a[U+0007]b.jpg')
  })

  it('is cut in its middle in a sentence where it is long', () => {
    expect(saidName('n'.repeat(80))).toBe('n'.repeat(80))
    expect(saidName('ute-')).toBe('ute\u2011')
    expect(saidName(`${'a'.repeat(60)}${'z'.repeat(60)}`)).toBe(`${'a'.repeat(40)}…${'z'.repeat(39)}`)
  })

  it('is shortened only where a part of it is missing', () => {
    expect(isShortened(done('Mein Foto.jpg', stored('Mein-Foto.jpg', ['address-form'])))).toBe(false)
    expect(isShortened(cut)).toBe(true)
    expect(isShortened(done('фото.jpg', stored('фото.jpg', [])))).toBe(false)
    expect(isShortened(done('a.jpg'))).toBe(false)
  })
})

describe('an upload whose name was shortened', () => {
  const reshaped = done('Mein Foto.jpg', stored('Mein-Foto.jpg', ['address-form']))

  it('says why and which name it had, one that was only reshaped says nothing', () => {
    expect(uploadStateView(cut, de).message).toEqual({
      message: 'Name gekürzt, weil er zu lang war. Buchstaben außerhalb von a–z brauchen mehr Platz.',
      lines: cutNames,
    })
    expect(uploadStateView(reshaped, de).message).toBeUndefined()
  })

  it('shows both names where they differ, also of a name of plain letters', () => {
    const given = `Sommerfest-${'n'.repeat(220)}-Hafen.jpg`
    const { message, lines } = partsOf(
      uploadStateView(done(given, stored(correctFileName(given).value, ['shortened'])), de).message ?? '',
    )
    expect(message).toBe('Name gekürzt, weil er zu lang war.')
    expect(lines).toEqual([
      expect.stringMatching(/^Ursprünglicher Name: Sommerfest-n+…n+-Hafen\.jpg$/),
      expect.stringMatching(/^Gespeicherter Name: Sommerfest-n+…n+\.jpg$/),
    ])
    expect(lines?.every((line) => line.length < 110)).toBe(true)
  })

  it('keeps what it says about its variants', () => {
    const failed = uploadStateView(cut, de, { phase: { kind: 'failed', failed: 1, total: 2 } }).message
    expect(failed).toEqual({
      message: de('media.tile.variantsFailedAsk'),
      lines: [de('corrections.shortenedWide'), ...cutNames],
    })
  })

  it('is counted in the header of the run, also while variants are pending', () => {
    const items: (QueueEntry & { filename: string; result?: { filename: string } })[] = [cut, reshaped]
    expect(uploadRunView(summarizeUploads(items), de, items)).toMatchObject({
      detail: '1 Dateiname gekürzt',
      liveText: 'Fertig: 2 von 2. 1 Dateiname gekürzt',
    })
    const two = [cut, { ...cut, id: 'b' }]
    expect(uploadRunView(summarizeUploads(two), de, two, [{ kind: 'pending' }, { kind: 'ready' }]).detail).toBe(
      '2 Dateinamen gekürzt',
    )
    expect(uploadRunView(summarizeUploads([reshaped]), de, [reshaped]).detail).toBeUndefined()
  })
})

it('words the shortened name in both languages', () => {
  expect(
    shortenedText((key, params) => translate(english, english, key, params), {
      filename: 'фотоапарат.jpg',
      result: { filename: 'фото.jpg' },
    }),
  ).toEqual({
    message: english['corrections.shortenedWide'],
    lines: ['Original name: фотоапарат.jpg', 'Stored name: фото.jpg'],
  })
})

it('says on the line of an uploaded file what cleaning took out of it', () => {
  const cleaned = {
    filename: 'logo.svg',
    _corrected: {
      corrections: [
        {
          path: '/files/0',
          changes: ['disallowed-markup'],
          markup: { removed: [{ element: 'script', count: 1 }], total: 1 },
        },
      ],
      total: 1,
    },
  }
  expect(uploadStateView(done('logo.svg', cleaned), de).message).toBe('Nicht erlaubten Code entfernt: <script>.')
  expect(isShortened(done('logo.svg', cleaned))).toBe(false)
})

it('counts the cleaned files in the header of the run, apart from the shortened names', () => {
  const markup = { removed: [{ element: 'script', count: 1 }], total: 1 }
  const cleaned = done('logo.svg', {
    filename: 'logo.svg',
    ...{ _corrected: { corrections: [{ path: '/files/0', changes: ['disallowed-markup'], markup }], total: 1 } },
  })
  const both = [cleaned, cut]
  expect(uploadRunView(summarizeUploads(both), de, both)).toMatchObject({
    detail: '1 Dateiname gekürzt. Nicht erlaubter Code aus 1 Datei entfernt',
    liveText: 'Fertig: 2 von 2. 1 Dateiname gekürzt. Nicht erlaubter Code aus 1 Datei entfernt',
  })
  expect(uploadRunView(summarizeUploads([cleaned, cleaned]), de, [cleaned, cleaned]).detail).toBe(
    'Nicht erlaubter Code aus 2 Dateien entfernt',
  )
})
