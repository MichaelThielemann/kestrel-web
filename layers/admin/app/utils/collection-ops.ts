import type { ServerPause } from './server-pause'
import type { DeleteRefusal, ReferenceTo, TranslationRefusal } from '#kestrel-admin/types/api'
import { PARENT_FIELD } from '../composables/usePathPreview'
import { isMountField } from './referrer-label'

/** An entry the server's answer says it would refuse to delete, with what keeps it. */
export interface BlockedEntry {
  id: string
  /** The documents whose links refuse the delete. */
  links: ReferenceTo[]
  children: ReferenceTo[]
  /** The collections mounted under the entry, and the single type that stores each assignment. */
  mounts: { collection: string; type: string }[]
  /** Something refuses for a reason this admin does not know. */
  other: boolean
  others: ReferenceTo[]
}

export interface BatchDeleteReport {
  count: number
  blocked: BlockedEntry[]
  /** The documents that would lose their target: they link to an entry whose delete is not refused. */
  broken: ReferenceTo[]
  /** The documents linking to an entry whose answer does not say whether the delete is refused. */
  unknown: ReferenceTo[]
  /** Some id has no refusal answer, so how many can go is not known. */
  undecided: boolean
  checked: boolean
  /** How many entries the check did not reach; absent when it reached all. */
  unverified?: number
  verifiable: boolean
  /** The ids in the order to delete them: every record after the selected ones it waits for, and those that stay last. */
  order: string[]
  /** The server was not ready to check the references; nothing may be deleted until it is. */
  pause?: ServerPause
  /** The reference check stopped because the session expired; nothing may be deleted until it is signed in again. */
  sessionExpired?: boolean
  /** What removing the asked translation would be refused for, empty when nothing; absent when unknown. */
  translation?: TranslationRefusal[]
  /** How many of the entries that can go are public now; absent for a collection without a publishing step. */
  offline?: number
  /** How many of them could not be read, so that whether they are public is not known. */
  unknownState?: number
  /** Every language a counted entry is public in, empty when all are public in the shown one alone. */
  offlineLocales?: string[]
  /** Whether an entry is public in the shown language. */
  shownLive?: boolean
  /** How many of the entries that can go have a working copy, in any language; absent where that was not asked. */
  copies?: number
  /** Of how many that is not known, because the working copies of a language could not be read. */
  copiesUnknown?: number
  /** Whether an entry, one that stays included, has a working copy in the shown language as far as that is known. */
  shownCopy?: boolean
}

const KNOWN_REASONS = new Set(['reference', 'child', 'mount'])

/**
 * Builds the report of a delete from the referrers and refusals of each id. An id missing from `refusalsById` is
 * unknown: it is never blocked, and its referrers among the selection are deleted before it.
 */
export function buildDeleteReport(
  ids: string[],
  referencesById: Map<string, ReferenceTo[]> = new Map(),
  checked = false,
  collection?: string,
  verifiable = true,
  refusalsById: Map<string, DeleteRefusal[]> = new Map(),
): BatchDeleteReport {
  const selected = new Set(ids)
  const isSelf = (type: string, id: string | undefined, of: string) => collection !== undefined && type === collection && id === of
  const referrersOf = (id: string) => (referencesById.get(id) ?? []).filter((r) => !isSelf(r.type, r.id, id))
  const satisfiable = (r: DeleteRefusal) => (r.reason === 'reference' || r.reason === 'child') && r.type === collection && r.id !== undefined && selected.has(r.id)

  const going = new Set<string>()
  const goesFirst = (type: string, id: string | undefined) => type === collection && id !== undefined && going.has(id)
  const freed = (id: string): boolean => {
    const refusals = refusalsById.get(id)
    if (refusals === undefined) return referrersOf(id).every((r) => !(r.type === collection && selected.has(r.id)) || going.has(r.id))
    return refusals.every((r) => satisfiable(r) && goesFirst(r.type, r.id))
  }
  for (let size = -1; size < going.size;) {
    size = going.size
    for (const id of ids) if (!going.has(id) && freed(id)) going.add(id)
  }

  const blocked: BlockedEntry[] = []
  const broken: ReferenceTo[] = []
  const unknown: ReferenceTo[] = []
  for (const id of ids) {
    const refusals = refusalsById.get(id)
    const referrers = referrersOf(id)
    if (refusals === undefined) {
      unknown.push(...referrers.filter((r) => !goesFirst(r.type, r.id)))
      continue
    }
    const mounted = refusals.some((r) => r.reason === 'mount')
    const children = new Set(refusals.flatMap((r) => (r.reason === 'child' && r.id !== undefined ? [r.id] : [])))
    const linkable = referrers.flatMap((r) => {
      const fields = r.fields.filter((field) => !(mounted && r.type === 'settings' && isMountField(field)) && !(r.type === collection && children.has(r.id) && field === PARENT_FIELD))
      return fields.length || !r.fields.length ? [{ ...r, fields }] : []
    })
    if (going.has(id)) {
      broken.push(...linkable.filter((r) => !goesFirst(r.type, r.id)))
      continue
    }
    const entry: BlockedEntry = { id, links: [], children: [], mounts: [], other: false, others: [] }
    for (const r of refusals) {
      if (satisfiable(r) && goesFirst(r.type, r.id)) continue
      const named = r.id === undefined ? [] : [{ type: r.type, id: r.id, fields: [] }]
      if (r.reason === 'mount') entry.mounts.push({ collection: r.collection ?? '', type: r.type })
      else if (r.reason === 'child') entry.children.push(...named)
      else if (r.reason === 'reference') {
        const rows = linkable.filter((row) => row.type === r.type && row.id === r.id)
        const listed = referrers.some((row) => row.type === r.type && row.id === r.id)
        entry.links.push(...(rows.length || listed ? rows : named))
      }
      if (!KNOWN_REASONS.has(r.reason)) {
        entry.other = true
        entry.others.push(...named)
      }
    }
    blocked.push(entry)
  }
  const unverified = verifiable && !checked ? ids.filter((id) => !referencesById.has(id)).length : 0
  return { count: ids.length, blocked, broken, unknown, undecided: ids.some((id) => !refusalsById.has(id)), checked, ...(unverified > 0 ? { unverified } : {}), verifiable, order: [...going, ...ids.filter((id) => !going.has(id))] }
}
