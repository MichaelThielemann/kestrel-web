/** One thing the admin search can jump to. */
export interface SearchEntry {
  /** Unique across all sources. */
  key: string
  /** Heading the entry is listed under. */
  group: string
  label: string
  /** Secondary text that is shown and searched too, such as a path or a folder. */
  detail?: string
  /** Secondary text that is shown in place of a missing `detail` and not searched. */
  note?: string
  /** Text that is searched but not shown, such as the slug of an entry that has no path. */
  alias?: string
  /** Short status text shown as a badge behind the label. */
  hint?: string
  to: string
}

export interface SearchSelection {
  entries: SearchEntry[]
  /** Whether matches beyond the per-group limit were left out. */
  capped: boolean
}

export const SEARCH_PER_GROUP = 8

/** How many entries of one collection are read for the search. */
export const SEARCH_MAX_LISTED = 2000

function fold(text: string): string {
  return text.trim().toLowerCase()
}

/** 0 when `label` starts with `query`, 1 when a word of it does, 2 when it contains it, 3 when only `detail` does, -1 for no match. */
export function matchRank(query: string, label: string, detail?: string): number {
  const needle = fold(query)
  if (needle === '') return 0
  const hay = label.toLowerCase()
  const at = hay.indexOf(needle)
  if (at === 0) return 0
  if (at > 0) return /[\s\-_/.,:;()]/.test(hay.charAt(at - 1)) ? 1 : 2
  return detail !== undefined && detail.toLowerCase().includes(needle) ? 3 : -1
}

/**
 * The entries that match `query`, grouped in the order the groups first appear. Within a group the better match
 * comes first and equal matches keep their given order; each group shows at most `perGroup` entries.
 */
export function selectEntries(
  query: string,
  entries: readonly SearchEntry[],
  perGroup = SEARCH_PER_GROUP,
): SearchSelection {
  const groups = new Map<string, { entry: SearchEntry; rank: number; at: number }[]>()
  entries.forEach((entry, at) => {
    const rank = matchRank(query, entry.label, [entry.detail, entry.alias].filter(Boolean).join(' ') || undefined)
    if (rank < 0) return
    groups.set(entry.group, [...(groups.get(entry.group) ?? []), { entry, rank, at }])
  })
  let capped = false
  const selected: SearchEntry[] = []
  for (const matches of groups.values()) {
    matches.sort((a, b) => a.rank - b.rank || a.at - b.at)
    if (matches.length > perGroup) capped = true
    selected.push(...matches.slice(0, perGroup).map((match) => match.entry))
  }
  return { entries: selected, capped }
}

/** Whether a key event is the shortcut that opens the search: Ctrl or Cmd with K and no other modifier. */
export function isSearchShortcut(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'isComposing'>,
): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.isComposing &&
    event.key.toLowerCase() === 'k'
  )
}

/** Whether a key event comes from a rich text editor, which keeps Ctrl/Cmd+K for itself. */
export function isRichtextTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('.ProseMirror') !== null
}

/** Whether the browser runs on an Apple platform, where the shortcut uses Cmd instead of Ctrl. */
export function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  const hint = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform
  return /Mac|iPhone|iPad|iPod/.test(hint ?? navigator.platform ?? '')
}
