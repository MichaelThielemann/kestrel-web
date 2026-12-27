import type { Correction, Corrections } from '#kestrel-core/app/types/api'
import { correctionsNotice, correctionsOf, type CorrectedKind, type CorrectedPlace } from '../../utils/corrections'
import type { DisplayText } from '../../utils/display-text'
import { placeName, type GapSchema } from '../../utils/gap-places'
import { humanizeFieldName } from '../../utils/humanize'
import { saidName } from '../../utils/upload-names'
import type { ActionDeps, Translate } from '../types'
import { toastDone } from './notify'

type SayDeps = Pick<ActionDeps, 't' | 'lang' | 'toast'>

type Place = Pick<CorrectedPlace, 'label' | 'kind' | 'given'>

/** What the values of a sent body are called, by the JSON Pointer of each. */
export type CorrectedFields = Readonly<Record<string, Place>>

/** `CorrectedFields`, or a function that names the place of a correction, for an answer that is a document. */
export type CorrectedNames = CorrectedFields | ((correction: Correction, answer: unknown) => Place)

/** An answer that may name corrections, with what it was about where the notice covers several, and the file name that was sent. */
export interface NamedAnswer {
  answer: unknown
  name?: string
  fileName?: string
}

const isIndex = (token: string) => /^\d+$/.test(token)

/** The place of `path` in `fields`: its own, or that of the value it lies in. The values of an uploaded file are named without its place in the request. */
export function placeIn(fields: CorrectedFields, path: string): Place {
  const tokens = path
    .replace(/^\/files\/\d+(?=\/)/, '')
    .split('/')
    .slice(1)
  for (let end = tokens.length; end > 0; end--) {
    const field = fields[`/${tokens.slice(0, end).join('/')}`]
    if (field) return field
  }
  return { label: humanizeFieldName(tokens.findLast((token) => !isIndex(token)) ?? path) }
}

const isDocument = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** The names of the places in the documents of a collection whose fields and blocks are `schema`. */
export const placesOf =
  (deps: Pick<SayDeps, 't' | 'lang'>, schema: GapSchema): CorrectedNames =>
  ({ path }, answer) => ({
    label: placeName(path, isDocument(answer) ? answer : null, schema, deps.lang?.() ?? 'en', deps.t),
  })

/**
 * What the server corrected in the values of `answers`, one notice for all of them; `null` when none names a
 * correction. Answers without a name are of one value sent several times, which is said once.
 */
export function correctedIn(
  deps: Pick<SayDeps, 't' | 'lang'>,
  answers: readonly NamedAnswer[],
  names: CorrectedNames = {},
): DisplayText | null {
  const places = new Map<Correction, Place>()
  const known = new Set<string>()
  let total = 0
  for (const { answer, name, fileName } of answers) {
    const said = correctionsOf(answer)
    const same = name === undefined ? JSON.stringify(said) : undefined
    if (said === null || (same !== undefined && known.has(same))) continue
    if (same !== undefined) known.add(same)
    total += said.total
    for (const correction of said.corrections) {
      const place = typeof names === 'function' ? names(correction, answer) : placeIn(names, correction.path)
      const given = fileName !== undefined && correction.path.endsWith('/filename') ? { given: fileName } : {}
      places.set(correction, {
        ...place,
        ...given,
        ...(name === undefined ? {} : { label: `${name} › ${place.label}` }),
      })
    }
  }
  if (places.size === 0) return null
  const all: Corrections = { corrections: [...places.keys()], total }
  return correctionsNotice(
    deps.t,
    deps.lang?.(),
    all,
    (correction) => places.get(correction) ?? { label: correction.path },
  )
}

/** Toasts `correctedIn`, where no message of success follows. */
export function sayCorrections(deps: SayDeps, answers: readonly NamedAnswer[], names?: CorrectedNames): void {
  toastDone(deps, null, correctedIn(deps, answers, names))
}

/** Toasts what the field `label` corrected in `name`, for a form that closes on saving it, and answers the toast. */
export function sayFieldCorrected(
  deps: Pick<SayDeps, 't' | 'toast'>,
  label: string,
  name: string,
  corrected: string | undefined,
): unknown {
  if (corrected === undefined) return undefined
  return toastDone(deps, null, {
    message: deps.t('corrections.lead'),
    lines: [`${deps.t('corrections.placeNamed', { label, name: saidName(name) })}: ${corrected}`],
  })
}

const named = (label: string, kind?: CorrectedKind) => (kind === undefined ? { label } : { label, kind })

/** The values of an account. */
export const accountFields = (t: Translate): CorrectedFields => ({
  '/username': named(t('users.colUsername')),
  '/roles': named(t('users.colRoles')),
})

/** The values of a start of a job over many entries. */
export const startFields = (t: Translate): CorrectedFields => ({
  '/body/folder': named(t('media.folderName'), 'folder'),
  '/body/comment': named(t('workflow.commentLabel')),
})

/** The values of a stored file and of a folder. */
export const mediaFields = (t: Translate): CorrectedFields => ({
  '/filename': named(t('mediaDetail.name'), 'fileName'),
  '/files': named(t('media.typeFile'), 'file'),
  '/folder': named(t('media.folderName'), 'folder'),
  '/path': named(t('media.folderName'), 'folder'),
  '/alt': named(t('mediaViewer.alt')),
  '/title': named(t('mediaViewer.titleLabel')),
  '/description': named(t('mediaViewer.descriptionLabel')),
  '/provenance/tool': named(t('mediaViewer.tool')),
  '/provenance/model': named(t('mediaViewer.model')),
})
