import type { RevisionAuthor, RevisionPage } from '#kestrel-admin/types/api'
import type { ActionDeps, Translate } from '../actions/types'

export function revisionAuthorName(t: Translate, author: RevisionAuthor): string {
  if (author.name !== null) return author.name
  return author.id === null ? t('revisions.deletedAuthor') : t('revisions.unknownAuthor')
}

/** The name of whoever wrote the newest version of a record; `null` when the record keeps no versions or they cannot be read. */
export async function headAuthor(deps: ActionDeps, collection: string, id: string, locale: string): Promise<string | null> {
  if (id === 'new' || !deps.capabilities.hasVerb(collection, 'revisions')) return null
  try {
    const page = await deps.api<RevisionPage>(deps.capabilities.verbRoute(collection, 'revisions', { id }), { query: { locale, limit: 1, offset: 0 }, background: true })
    const newest = page.items[0]
    return newest ? revisionAuthorName(deps.t, newest.author) : null
  } catch {
    return null
  }
}
