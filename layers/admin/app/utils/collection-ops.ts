import type { ServerPause } from './server-pause'
import type { DeleteRefusal, ReferenceTo, TranslationRefusal } from '#kestrel-admin/types/api'
import { consentTo, takesConsent, type DeleteConsent, type DeleteCounts } from './delete-consent'
import { PARENT_FIELD } from '../composables/usePathPreview'
import { uniquePages } from './media-removal'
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
  /** The delete touches more addresses than one step may. */
  cascade?: { cost?: number; limit?: number }
  others: ReferenceTo[]
}

/** What loses its address with the entries that can go: the pages directly below them, the collections mounted there and how many entries that are, known for one entry only. */
export interface LostAddresses {
  total?: number
  children: ReferenceTo[]
  mounts: BlockedEntry['mounts']
}

/** An entry that is in use, with the entries that use it and how many more of them the account may not read. */
export interface UsedEntry {
  id: string
  refs: ReferenceTo[]
  hidden: number
}

export interface BatchDeleteReport {
  count: number
  blocked: BlockedEntry[]
  /** The documents that would lose their target: they link to an entry whose delete is not refused. */
  broken: ReferenceTo[]
  /** How many more of them the account may not read. */
  brokenHidden?: number
  /** For one entry: how many more the server counts that use it through their place, as a subpage or by a mount. */
  brokenByPlace?: number
  /** Which of several entries that can go are in use, each with what uses it. */
  used?: UsedEntry[]
  /** What deleting each entry has to agree to, by its id; an entry that breaks nothing is absent. */
  consent?: ReadonlyMap<string, DeleteConsent>
  losing?: LostAddresses
  /** Whether the home page is among the entries that can go. */
  home?: boolean
  /** The addresses redirect rules send visitors to that lead nowhere afterwards. */
  redirects?: string[]
  /** What about their addresses could not be read, so that neither of the two is known: the pages themselves or the redirect rules alone. */
  addressesUnread?: 'pages' | 'redirects'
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

function countsWithout(gone: readonly DeleteRefusal[], counts: DeleteCounts | undefined): DeleteCounts | undefined {
  if (counts === undefined || gone.length === 0) return counts
  const less = (n: number | undefined, reason: string) =>
    n === undefined ? undefined : Math.max(0, n - gone.filter((r) => r.reason === reason).length)
  return { ...counts, total: less(counts.total, 'reference'), losing: less(counts.losing, 'child') }
}

/**
 * Builds the report of a delete from the referrers, refusals and counts of each id. A refusal that takes consent blocks
 * nothing: what it breaks is reported and agreed to. An id missing from `refusalsById` is
 * unknown: it is never blocked, and its referrers among the selection are deleted before it.
 */
export function buildDeleteReport(
  ids: string[],
  referencesById: Map<string, ReferenceTo[]> = new Map(),
  checked = false,
  collection?: string,
  verifiable = true,
  refusalsById: Map<string, DeleteRefusal[]> = new Map(),
  countsById: ReadonlyMap<string, DeleteCounts> = new Map(),
): BatchDeleteReport {
  const selected = new Set(ids)
  const isSelf = (type: string, id: string | undefined, of: string) =>
    collection !== undefined && type === collection && id === of
  const referrersOf = (id: string) => (referencesById.get(id) ?? []).filter((r) => !isSelf(r.type, r.id, id))
  const satisfiable = (r: DeleteRefusal) =>
    (r.reason === 'reference' || r.reason === 'child') &&
    r.type === collection &&
    r.id !== undefined &&
    selected.has(r.id)

  const going = new Set<string>()
  const goesFirst = (type: string, id: string | undefined) => type === collection && id !== undefined && going.has(id)
  const freed = (id: string): boolean => {
    const refusals = refusalsById.get(id)
    if (refusals === undefined)
      return referrersOf(id).every((r) => !(r.type === collection && selected.has(r.id)) || going.has(r.id))
    return refusals.every((r) => satisfiable(r) && goesFirst(r.type, r.id))
  }
  const agreeable = (id: string): boolean =>
    refusalsById.get(id)?.every((r) => takesConsent(r) || (satisfiable(r) && goesFirst(r.type, r.id))) === true
  for (let size = -1; size < going.size;) {
    size = going.size
    for (const id of ids) if (!going.has(id) && freed(id)) going.add(id)
    const agreed = size === going.size ? ids.find((id) => !going.has(id) && agreeable(id)) : undefined
    if (agreed !== undefined) going.add(agreed)
  }

  const turn = new Map([...going].map((id, i) => [id, i]))
  const goneBefore = (r: DeleteRefusal, id: string) =>
    satisfiable(r) && (turn.get(r.id ?? '') ?? Infinity) < (turn.get(id) ?? 0)

  const blocked: BlockedEntry[] = []
  const broken: ReferenceTo[] = []
  const unknown: ReferenceTo[] = []
  const consent = new Map<string, DeleteConsent>()
  const losing: LostAddresses = { children: [], mounts: [] }
  const used: UsedEntry[] = []
  let brokenHidden = 0
  let brokenByPlace = 0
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
      const fields = r.fields.filter(
        (field) =>
          !(mounted && r.type === 'settings' && isMountField(field)) &&
          !(r.type === collection && children.has(r.id) && field === PARENT_FIELD),
      )
      return fields.length || !r.fields.length ? [{ ...r, fields }] : []
    })
    if (going.has(id)) {
      const refs = linkable.filter((r) => !goesFirst(r.type, r.id))
      const hidden = countsById.get(id)?.hidden ?? 0
      broken.push(...refs)
      brokenHidden += hidden
      if (ids.length > 1 && refs.length + hidden > 0) used.push({ id, refs, hidden })
      const agreed = consentTo(
        refusals.filter((r) => !goneBefore(r, id)),
        countsWithout(
          refusals.filter((r) => goneBefore(r, id)),
          countsById.get(id),
        ),
      )
      if (Object.keys(agreed).length > 0) consent.set(id, agreed)
      for (const r of refusals) {
        if (r.reason === 'mount') losing.mounts.push({ collection: r.collection ?? '', type: r.type })
        else if (r.reason === 'child' && r.id !== undefined && !goesFirst(r.type, r.id))
          losing.children.push({ type: r.type, id: r.id, fields: [] })
      }
      if (ids.length === 1)
        brokenByPlace = Math.max(0, (agreed.breakReferences ?? 0) - uniquePages(refs).length - hidden)
      if (ids.length === 1 && agreed.breakAddresses !== undefined) losing.total = agreed.breakAddresses
      continue
    }
    const entry: BlockedEntry = { id, links: [], children: [], mounts: [], other: false, others: [] }
    for (const r of refusals) {
      if (takesConsent(r) || (satisfiable(r) && goesFirst(r.type, r.id))) continue
      const named = r.id === undefined ? [] : [{ type: r.type, id: r.id, fields: [] }]
      if (r.reason === 'mount') entry.mounts.push({ collection: r.collection ?? '', type: r.type })
      else if (r.reason === 'child') entry.children.push(...named)
      else if (r.reason === 'reference') {
        const rows = linkable.filter((row) => row.type === r.type && row.id === r.id)
        const listed = referrers.some((row) => row.type === r.type && row.id === r.id)
        entry.links.push(...(rows.length || listed ? rows : named))
      }
      if (r.reason === 'cascadeTooLarge') entry.cascade = { cost: r.cost, limit: r.maxCascade }
      else if (!KNOWN_REASONS.has(r.reason)) {
        entry.other = true
        entry.others.push(...named)
      }
    }
    blocked.push(entry)
  }
  const unverified = verifiable && !checked ? ids.filter((id) => !referencesById.has(id)).length : 0
  return {
    count: ids.length,
    blocked,
    broken,
    unknown,
    ...(brokenHidden > 0 ? { brokenHidden } : {}),
    ...(brokenByPlace > 0 ? { brokenByPlace } : {}),
    ...(used.length > 0 ? { used } : {}),
    ...(consent.size > 0 ? { consent } : {}),
    ...(losing.children.length + losing.mounts.length > 0 ? { losing } : {}),
    undecided: ids.some((id) => !refusalsById.has(id)),
    checked,
    ...(unverified > 0 ? { unverified } : {}),
    verifiable,
    order: [...going, ...ids.filter((id) => !going.has(id))],
  }
}
