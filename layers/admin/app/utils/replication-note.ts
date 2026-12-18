/** The known situations a replication status note reports, in the order the summary lists them. */
export type ReplicationNoteKind = 'restorePrepared' | 'emptyStart' | 'syncBehind' | 'otherWriter' | 'largeDatabase' | 'other'

const PATTERNS: readonly (readonly [ReplicationNoteKind, RegExp])[] = [
  ['restorePrepared', /a restore is prepared/],
  ['emptyStart', /held no snapshot at start/],
  ['syncBehind', /no sync has succeeded/],
  ['otherWriter', /another process writes to this replica/],
  ['largeDatabase', /above databaseSizeNoteBytes/],
]

/**
 * The situations a replication note reports, read from the server's English text. A note that matches none of
 * them, or carries more than the matched ones name, adds `other`.
 */
export function replicationNoteKinds(note: string): ReplicationNoteKind[] {
  const kinds = PATTERNS.filter(([, pattern]) => pattern.test(note)).map(([kind]) => kind)
  const parts = note.split(/;\s*(?=replication\/|[a-z]+\/[a-z-]+:)/).filter((part) => part.trim() !== '')
  const unmatched = parts.some((part) => !PATTERNS.some(([, pattern]) => pattern.test(part)))
  return unmatched || kinds.length === 0 ? [...kinds, 'other'] : kinds
}

/** Whether a note reports only the empty first start, which is expected and asks for no action on a first start. */
export function isExpectedFirstStart(kinds: readonly ReplicationNoteKind[]): boolean {
  return kinds.length === 1 && kinds[0] === 'emptyStart'
}
