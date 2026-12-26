import type { ApiErrorDetails, ApiFieldError, ApiPathConflict } from '#kestrel-admin/types/api'
import type { ActionDeps } from './types'
import { PARENT_FIELD, SLUG_FIELD } from '../composables/usePathPreview'
import { isParentCode, isTreeReason, parentReasonText, treeReasonText, type UneditableRecord } from '../utils/path-reasons'
import { humanizeFieldName } from '../utils/humanize'
import { seesServerDetail } from '../utils/reason-text'
import { isLanguageRefusal, languageRefusal } from '../utils/language-refusal'
import { takenAddress } from '../utils/taken-address'

export interface PathProblems {
  /** The details with every recognised path problem worded in the admin language; unchanged when none was recognised. */
  details: ApiErrorDetails | undefined
  /** All field messages of `details` joined; empty when no path problem was recognised. */
  text: string
  /** The recognised path problems alone, in the admin language, without duplicates. */
  texts: string[]
  /** The one taken address the details are about, when they are about nothing else. */
  taken?: { message: string, fix: string }
  /** The field messages that are not path problems. */
  rest: ApiFieldError[]
  /** What to do about a refused cascade, apart from its sentence. */
  fix?: string
  /** What to fill in for the languages that cannot go live, for a reader who can edit what was sent; a stored version or an entry in the trash cannot be. */
  languageFix?: string
}

function takenStatement(deps: ActionDeps, startPage: boolean, { path, locale }: { path: string, locale: string }, conflict: ApiPathConflict | undefined): { message: string, fix: string } {
  const holder = conflict && deps.capabilities.hasVerb(conflict.type, 'readAny') ? conflict.label : undefined
  return takenAddress(deps.t, { startPage, path, locale, holder })
}

const PATH_REASONS: readonly string[] = ['taken', 'locale', 'reserved']

function pathProblemText(deps: ActionDeps, field: ApiFieldError, conflicts: readonly ApiPathConflict[], startPage: boolean, record?: UneditableRecord): string | undefined {
  const { reason, path, locale } = field
  const parentField = field.field === PARENT_FIELD
  const pathReason = reason !== undefined && PATH_REASONS.includes(reason)
  if (isTreeReason(reason)) return treeReasonText(deps.t, field, deps.collectionLabel ?? humanizeFieldName, record) ?? deps.t(parentField ? 'field.parent.reason.unknown' : 'field.slug.reason.unknown')
  if (!parentField && field.field !== SLUG_FIELD && !pathReason) return undefined
  const unknown = deps.t(parentField ? 'field.parent.reason.unknown' : 'field.slug.reason.unknown')
  if (reason === undefined) return parentField ? unknown : undefined
  if (reason === 'locale' && field.segment !== undefined) return deps.t('field.slug.locale', { slug: field.segment })
  if (reason === 'reserved' && path !== undefined && field.reservedPath !== undefined) return deps.t('field.slug.reason.reserved', { path, reserved: field.reservedPath })
  if (reason === 'taken' && path !== undefined && locale !== undefined) {
    return takenStatement(deps, startPage, { path, locale }, conflicts.find((entry) => entry.path === path && entry.locale === locale)).message
  }
  if (isParentCode(reason)) return parentReasonText(deps.t, reason)
  return unknown
}

/**
 * Words the path problems of a rejected write (a taken path, a reserved path, a locale code as a path, a page above
 * that has no slug or does not exist, a page tree that would become invalid, a language that cannot go live without
 * its slug or its texts) in the admin language. The slug and parent fields are read, and a tree or language reason on
 * any field. A problem is recognised by the field error's `reason` with its `path`, `locale`, `segment` or
 * `reservedPath`; a reason this admin does not know, or one without its values, and any error of the parent field
 * without a reason read as a general sentence, never as the server text. A reason of a path problem is recognised on
 * any field, and each conflict of `details.conflicts` is worded even when no field error names it. The page that holds
 * a path is named only for a caller who may read its collection.
 * With `startPage`, for an address left empty at top level, a taken path is worded as the start page's and belongs to the address,
 * also where the answer lays it on the parent.
 */
export function localizedPathProblems(deps: ActionDeps, details: ApiErrorDetails | undefined, record?: UneditableRecord, startPage = false): PathProblems {
  const conflicts = details?.conflicts ?? []
  if (details === undefined) return { details, text: '', texts: [], rest: [] }
  const texts: string[] = []
  const rest: ApiFieldError[] = []
  const language = languageRefusal(deps.t, details)
  const fields = (details.fields ?? []).map((entry) => {
    const field = startPage && entry.field === PARENT_FIELD && entry.reason === 'taken' ? { ...entry, field: SLUG_FIELD } : entry
    const text = isLanguageRefusal(field.reason) ? language?.message : pathProblemText(deps, field, conflicts, startPage, record)
    if (text === undefined) {
      rest.push(field)
      return field
    }
    if (!texts.includes(text)) texts.push(text)
    return { ...field, message: text }
  })
  for (const conflict of conflicts) {
    const { message } = takenStatement(deps, startPage, conflict, conflict)
    if (!texts.includes(message)) texts.push(message)
  }
  if (texts.length === 0) return { details, text: '', texts, rest }
  const [only] = texts
  const onlyTaken = texts.length === 1 && (details.fields ?? []).every((field) => field.reason === 'taken' && field.path !== undefined)
  const taken = only !== undefined && onlyTaken ? { message: only, fix: deps.t(startPage ? 'field.slug.homeTaken.fix' : 'field.slug.taken.fix') } : undefined
  const readable = (conflict: ApiPathConflict) => deps.capabilities.hasVerb(conflict.type, 'readAny')
  const cascade = (details.fields ?? []).some((field) => field.reason === 'cascadeTooLarge')
  const unhomed = record !== undefined && (details.fields ?? []).some((field) => field.reason === 'homeHasNoChildren')
  return {
    ...(unhomed ? { fix: deps.t('trash.tree.homeHasNoChildren.fix') } : {}),
    ...(cascade ? { fix: deps.t(seesServerDetail() ? 'reason.site.cascadeTooLarge.adminFix' : 'reason.askAdministrator') } : {}),
    ...(language ? { languageFix: language.fix } : {}),
    details: { ...details, fields, conflicts: conflicts.map((conflict) => (readable(conflict) ? conflict : { ...conflict, label: '' })) },
    ...(taken === undefined ? {} : { taken }),
    text: [...new Set(fields.map((field) => field.message))].join('; '),
    texts,
    rest,
  }
}
