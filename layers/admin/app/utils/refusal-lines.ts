import type { ApiErrorDetails, ApiFieldError } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'
import { MEDIA_TARGET } from '#kestrel-core/held-references'
import { BLOCKS_FIELD } from './block-fields'
import { placeName } from './gap-places'
import { humanizeFieldName } from './humanize'
import { mediaTypeText } from './media-type-text'
import { missingKind } from './notice-place'
import { isParentCode, isTreeReason, parentReasonText, treeReasonText } from './path-reasons'
import { humanizeSchemaProblem, schemaMessageProblem } from './schema-messages'
import { causeAndFix, validationText } from './validation-text'
import { withoutNullBranch } from './schema-problems'

/** What the details of a refusal say in the admin's words. */
export interface RefusalLines {
  /** One sentence per thing the admin can word. */
  lines: string[]
  /** Whether the answer also names something the admin has no words for. */
  rest: boolean
}

function pathLine(t: Translate, entry: ApiFieldError): string | undefined {
  const { reason, path, locale, segment, reservedPath } = entry
  if (isTreeReason(reason)) return treeReasonText(t, entry, humanizeFieldName)
  if (isParentCode(reason)) return parentReasonText(t, reason)
  if (reason === 'taken' && path !== undefined && locale !== undefined)
    return t('editor.pathTaken', { path, locale: locale.toUpperCase() })
  if (reason === 'reserved' && path !== undefined && reservedPath !== undefined)
    return t('field.slug.reason.reserved', { path, reserved: reservedPath })
  return reason === 'locale' && segment !== undefined ? t('field.slug.locale', { slug: segment }) : undefined
}

/** The parts of a problem path, without its `$` or its slashes. */
export const segmentsOf = (path: string): string[] =>
  path
    .replace(/^\$\.?|^\//, '')
    .split(/[./]/)
    .filter(Boolean)

/** What the sentences of a refusal are built with. */
export interface RefusalNames {
  /** The label of a field; `undefined` for a field the reader does not have. */
  label?: (field: string) => string | undefined
  /** The step that refused, which names the field a path that starts with a position is about. */
  step?: string
  /** The key of the blocks field, `BLOCKS_FIELD` unless given. */
  blocksField?: string
  lang?: string
}

/** The field the schema check of `step` looks at: `links` for `validate.check:pages.links`, also with an argument behind it, `undefined` for a step that names none. */
export const checkedField = (step: string | undefined): string | undefined =>
  /:[^.:]+\.([^.:?]+)(?:\?.*)?$/.exec(step ?? '')?.[1]

/**
 * Where a problem path that starts with a position lies in the list `field`, whose definitions are not at hand: every
 * row and block on the way and the field at its end, as `placeName` gives them.
 */
export function positionPlace(
  t: Translate,
  lang: string | undefined,
  list: { field?: string; label?: string; block: boolean },
  segments: readonly string[],
): string {
  const { field, label, block } = list
  const fields =
    field === undefined
      ? {}
      : {
          [field]: {
            type: block ? 'blocks' : 'repeater',
            required: false,
            unique: false,
            ...(label === undefined ? {} : { label }),
          },
        }
  return placeName(`/${[...Object.keys(fields), ...segments].join('/')}`, null, { fields, blocks: [] }, lang ?? 'en', t)
}

/** What a reference to nothing says: that its file is gone or, for any other target, its entry. */
export const missingText = (t: Translate, target: string): string =>
  t(target === MEDIA_TARGET ? 'field.media.missing' : 'field.relation.missing')

/** The way out of references to nothing with these targets. */
export const missingFix = (t: Translate, targets: readonly string[]): string =>
  t(`editor.missing.fix.${missingKind(targets.map((target) => (target === MEDIA_TARGET ? 'file' : 'entry')))}`)

/** What is missing at a field that holds references to nothing with these targets, with the way out on a line of its own. */
export const missingFieldText = (t: Translate, targets: readonly string[]): string =>
  causeAndFix(t, [...new Set(targets.map((target) => missingText(t, target)))].join(' '), missingFix(t, targets))

/**
 * The sentences for `details.refs`, `details.fields` and `details.problems`, each field led by its label. A reference
 * to nothing reads as `missingText`, without its collection or id; a schema message no rule knows and a field the
 * reader does not have count as `rest`.
 */
export function refusalLines(
  t: Translate,
  details: ApiErrorDetails | undefined,
  names: RefusalNames = {},
): RefusalLines {
  const { step, lang } = names
  const label = names.label ?? humanizeFieldName
  const said = new Set<string>()
  let rest = false
  const say = (field: string, text: string) => {
    const name = label(field)
    if (name === undefined) rest = true
    else said.add(`${name}: ${text}`)
  }
  const refs = details?.refs ?? []
  const referring = new Set(refs.map((ref) => ref.field))
  for (const ref of refs)
    say(
      ref.field,
      ref.accept !== undefined && ref.contentType !== undefined
        ? mediaTypeText(t, ref.accept, ref.contentType)
        : missingText(t, ref.to),
    )
  const fields = (details?.fields ?? []).filter((entry) => !referring.has(entry.field))
  for (const entry of fields) {
    const path = pathLine(t, entry)
    const problem = schemaMessageProblem(entry.message)
    if (path !== undefined) said.add(path)
    else if (problem) say(entry.field, validationText(t, lang, problem))
    else rest = true
  }
  const checked = checkedField(step)
  const isBlocks = checked === (names.blocksField ?? BLOCKS_FIELD)
  const checkedName = checked === undefined ? undefined : label(checked)
  for (const problem of withoutNullBranch(details?.problems ?? [])) {
    const worded = humanizeSchemaProblem(t, lang, segmentsOf(problem.path), problem.message)
    const [field] = worded.segments
    const inBlock = field !== undefined && /^\d+$/.test(field)
    const repeated =
      field === undefined
        ? fields.some((entry) => entry.message === problem.message)
        : referring.has(inBlock ? (checked ?? BLOCKS_FIELD) : field)
    if (repeated) continue
    if (field === undefined || schemaMessageProblem(problem.message) === null) rest = true
    else if (!inBlock) say(field, worded.message)
    else if (checked !== undefined && checkedName === undefined) rest = true
    else
      said.add(
        `${positionPlace(t, lang, { field: checked, label: checkedName, block: isBlocks }, worded.segments)}: ${worded.message}`,
      )
  }
  return { lines: [...said], rest }
}
