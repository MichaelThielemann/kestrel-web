import type { Translate } from '../actions/types'
import { correctionText, correctionsOf, visibleName, type SaidCorrection } from './corrections'
import type { DisplayText } from './display-text'
import { middleCut } from './middle-cut'

interface NamedUpload {
  filename: string
  result?: { filename: string }
}

const SAID = 80

/** `name` for a sentence: without its middle where it is long, and with a hyphen at its end that keeps the closing quote on its line. */
export const saidName = (name: string): string => middleCut(visibleName(name), SAID).replace(/-$/, '\u2011')

/** The name an upload goes by: the one its file is stored under once it is, before that the one it was given. */
export const uploadName = ({ filename, result }: NamedUpload): string => visibleName(result?.filename ?? filename)

const LOST = ['shortened', 'disallowed-markup'] as const

/** What an uploaded file has lost: a part of the name it was given, and what cleaning took out of it. The other corrections show in its stored name. */
export const lostIn = ({ result }: Pick<NamedUpload, 'result'>): SaidCorrection[] =>
  correctionsOf(result)?.corrections.flatMap((correction) =>
    LOST.filter((change) => correction.changes.includes(change)).map((change) => ({
      ...correction,
      changes: [change],
    })),
  ) ?? []

const lossOf = (upload: Pick<NamedUpload, 'result'>, lost: (typeof LOST)[number]) =>
  lostIn(upload).find(({ changes }) => changes.includes(lost))

/** Whether a part of the name an upload was given is not in the one it is stored under. */
export const isShortened = (upload: Pick<NamedUpload, 'result'>): boolean => lossOf(upload, 'shortened') !== undefined

/** What cleaning took out of an uploaded file, in one line; `undefined` for a file that is stored as it was sent. */
export function cleanedText(t: Translate, upload: Pick<NamedUpload, 'result'>): string | undefined {
  const cleaned = lossOf(upload, 'disallowed-markup')
  return cleaned === undefined ? undefined : (correctionText(t, undefined, cleaned, { kind: 'file' }) ?? undefined)
}

/** What a shortened upload says: why a part of its name is missing, the name it was given and the one it is stored under. */
export const shortenedText = (t: Translate, { filename, result }: NamedUpload): DisplayText => ({
  message: correctionText(t, undefined, { changes: ['shortened'] }, { given: filename }) ?? '',
  lines: [
    t('media.upload.givenName', { name: saidName(filename) }),
    ...(result === undefined ? [] : [t('media.upload.storedName', { name: saidName(result.filename) })]),
  ],
})
