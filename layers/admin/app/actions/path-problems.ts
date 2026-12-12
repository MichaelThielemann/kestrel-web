import type { ApiErrorDetails, ApiFieldError, ApiPathConflict } from '#kestrel-admin/types/api'
import type { ActionDeps } from './types'
import { parentReasonText } from '../utils/path-reasons'

export interface PathProblems {
  /** The details with every recognised path problem worded in the admin language; unchanged when none was recognised. */
  details: ApiErrorDetails | undefined
  /** All field messages of `details` joined; empty when no path problem was recognised. */
  text: string
  /** The recognised path problems alone, in the admin language, without duplicates. */
  texts: string[]
  /** The field messages that are not path problems. */
  rest: ApiFieldError[]
}

function takenText(deps: ActionDeps, conflict: ApiPathConflict): string {
  const locale = conflict.locale.toUpperCase()
  return deps.capabilities.hasVerb(conflict.type, 'readAny')
    ? deps.t('field.slug.taken', { path: conflict.path, locale, label: conflict.label })
    : deps.t('editor.pathTaken', { path: conflict.path, locale })
}

function pathProblemText(deps: ActionDeps, field: ApiFieldError, conflicts: readonly ApiPathConflict[], parent: string | undefined): string | undefined {
  const { reason, path, locale } = field
  if (reason === undefined) return undefined
  if (reason === 'locale' && field.segment !== undefined) return deps.t('field.slug.locale', { slug: field.segment })
  if (reason === 'reserved' && path !== undefined && field.reservedPath !== undefined) return deps.t('field.slug.reason.reserved', { path, reserved: field.reservedPath })
  if (reason === 'taken' && path !== undefined && locale !== undefined) {
    const conflict = conflicts.find((entry) => entry.path === path && entry.locale === locale)
    return conflict === undefined ? deps.t('editor.pathTaken', { path, locale: locale.toUpperCase() }) : takenText(deps, conflict)
  }
  if (reason === 'parentWithoutSlug' || reason === 'parentMissing') return parentReasonText(deps.t, reason, parent)
  return deps.t('field.slug.reason.unknown')
}

/**
 * Words the path problems of a rejected write (a taken path, a reserved path, a locale code as a path) in the admin
 * language. A problem is recognised by the field error's `reason` with its `path`, `locale`, `segment` or
 * `reservedPath`, or `parentWithoutSlug` and `parentMissing` with the title of the page above when the form knows it;
 * a reason this admin does not know, or one without its values, reads as an address that cannot be used. The page that
 * holds a path is named only for a caller who may read its collection.
 */
export function localizedPathProblems(deps: ActionDeps, details: ApiErrorDetails | undefined, parent?: string): PathProblems {
  const conflicts = details?.conflicts ?? []
  if (details === undefined) return { details, text: '', texts: [], rest: [] }
  const texts: string[] = []
  const rest: ApiFieldError[] = []
  const fields = (details.fields ?? []).map((field) => {
    const text = pathProblemText(deps, field, conflicts, parent)
    if (text === undefined) {
      rest.push(field)
      return field
    }
    if (!texts.includes(text)) texts.push(text)
    return { ...field, message: text }
  })
  if (texts.length === 0) return { details, text: '', texts, rest }
  const readable = (conflict: ApiPathConflict) => deps.capabilities.hasVerb(conflict.type, 'readAny')
  return {
    details: { ...details, fields, conflicts: conflicts.map((conflict) => (readable(conflict) ? conflict : { ...conflict, label: '' })) },
    text: [...new Set(fields.map((field) => field.message))].join('; '),
    texts,
    rest,
  }
}
