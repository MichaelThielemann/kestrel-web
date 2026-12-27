import type { RevisionDetail, RevisionPage } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'

const NEEDED = ['revisions', 'revision', 'restoreRevision'] as const

/** Whether the person signed in can read and restore the versions of a record of `collection`. */
export const canRestoreVersions = ({ capabilities }: Pick<ActionDeps, 'capabilities'>, collection: string): boolean =>
  NEEDED.every((verb) => capabilities.hasVerb(collection, verb))

const TIMEOUT_MS = 2000

export interface StoredVersionQuery {
  collection: string
  id: string
  locale: string
  /** How many of the newest versions the server keeps; undefined when it does not say. */
  kept: number | undefined
  /** The most versions the coming write adds. */
  adds: number
  isStored: (snapshot: Record<string, unknown>) => boolean
}

/**
 * Whether the person signed in can restore a record as it is stored now once a write replaced it: its newest version
 * has a content that `isStored` and outlives the versions the write adds. Null when that cannot be read in time.
 */
export async function canRestoreStored(
  deps: ActionDeps,
  { collection, id, locale, kept, adds, isStored }: StoredVersionQuery,
): Promise<boolean | null> {
  const { api, capabilities } = deps
  if (!canRestoreVersions(deps, collection)) return false
  const request = { background: true, timeout: TIMEOUT_MS }
  try {
    const {
      items: [newest],
    } = await api<RevisionPage>(capabilities.verbRoute(collection, 'revisions', { id }), {
      query: { locale, limit: 1, offset: 0 },
      ...request,
    })
    if (!newest || newest.skipped) return false
    if (kept !== undefined && kept <= adds && !newest.live && newest.label === null) return false
    const { snapshot } = await api<Pick<RevisionDetail, 'snapshot'>>(
      capabilities.verbRoute(collection, 'revision', { id, revisionId: newest.id }),
      { query: { locale }, ...request },
    )
    return snapshot ? isStored(snapshot) : false
  } catch {
    return null
  }
}
