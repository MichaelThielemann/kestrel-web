import type { ApiErrorDetails, ApiFieldError, ApiPathConflict } from '#kestrel-admin/types/api'
import type { ActionDeps } from './types'

const LOCALE_CODE_PROBLEM = /^"(.+)" is a locale code and cannot start a path$/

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

function pathProblemText(deps: ActionDeps, message: string, conflicts: readonly ApiPathConflict[]): string | undefined {
  const conflict = conflicts.find((entry) => message.startsWith(`${entry.path} (`))
  if (conflict !== undefined) {
    const locale = conflict.locale.toUpperCase()
    return deps.capabilities.hasVerb(conflict.type, 'readAny')
      ? deps.t('field.slug.taken', { path: conflict.path, locale, label: conflict.label })
      : deps.t('editor.pathTaken', { path: conflict.path, locale })
  }
  const slug = LOCALE_CODE_PROBLEM.exec(message)?.[1]
  return slug === undefined ? undefined : deps.t('field.slug.locale', { slug })
}

/**
 * Words the path problems of a rejected write ("taken by", locale code as a path) in the admin language. A problem
 * is recognised by its path and locale in `details.conflicts`, never by the server's wording, and names the page that
 * holds the path only for a caller who may read its collection.
 */
export function localizedPathProblems(deps: ActionDeps, details: ApiErrorDetails | undefined): PathProblems {
  const conflicts = details?.conflicts ?? []
  if (details === undefined) return { details, text: '', texts: [], rest: [] }
  const texts: string[] = []
  const rest: ApiFieldError[] = []
  const fields = (details.fields ?? []).map((field) => {
    const text = pathProblemText(deps, field.message, conflicts)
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
