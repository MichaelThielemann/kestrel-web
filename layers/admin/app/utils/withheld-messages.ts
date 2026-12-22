import type { DeliveryEntry, StaleStatus } from '#kestrel-admin/types/api'

type Translate = (key: string, params?: Record<string, unknown>) => string

/** What the editor says about a page whose address is not shown as a page: its word, and a detail that follows whether the last rendered file is still at the address. */
export function withheldStatus(t: Translate, withheld: NonNullable<DeliveryEntry['withheld']>, path: string | null): { word: string, detail: string } {
  if (withheld.reason === 'gone') return { word: t('editorStatus.word.gone'), detail: t('editorStatus.live.gone', { path: path ?? '' }) }
  const key = withheld.filesKept ? 'editorStatus.live.redirectedKept' : 'editorStatus.live.redirectedRemoved'
  return { word: t('editorStatus.word.redirected'), detail: t(key, { path: path ?? '', target: withheld.target }) }
}

/** One withheld address of a group; `target` for a redirected one, `note` where the addresses of the group differ in what happened to their file. */
export interface WithheldRow { key: string, path: string, target?: string, note?: string }

/** The addresses withheld for one reason: the sentence about all of them, the listed ones and how many more there are. */
export interface WithheldGroup { reason: 'redirected' | 'gone', text: string, rows: WithheldRow[], more: number }

function counted(t: Translate, key: string, n: number): string {
  return t(n === 1 ? `${key}One` : key, { n })
}

/**
 * One group per reason that has addresses. The sentence about redirected addresses says their files stayed or are
 * not delivered when that holds for every one of them, else each row says it; addresses beyond the listed ones are
 * taken to follow the current setting.
 */
export function withheldGroups(t: Translate, status: StaleStatus | null): WithheldGroup[] {
  if (!status) return []
  const { redirected, gone, redirectedFiles, outputs } = status.withheld
  const groups: WithheldGroup[] = []
  if (redirected > 0) {
    const listed = outputs.flatMap((output) => (output.reason === 'redirected' ? [output] : []))
    const kept = new Set(listed.map((output) => output.filesKept))
    if (listed.length < redirected) kept.add(redirectedFiles === 'keep')
    const mixed = kept.size > 1
    const key = mixed ? 'delivery.redirectedMixed' : kept.has(true) ? 'delivery.redirectedKept' : 'delivery.redirectedRemoved'
    groups.push({
      reason: 'redirected',
      text: counted(t, key, redirected),
      rows: listed.map((output): WithheldRow => {
        const row: WithheldRow = { key: `${output.type}/${output.docId}/${output.locale}`, path: output.path, target: output.target }
        if (mixed) row.note = t(output.filesKept ? 'delivery.fileKept' : 'delivery.fileNone')
        return row
      }),
      more: redirected - listed.length,
    })
  }
  if (gone > 0) {
    const listed = outputs.filter((output) => output.reason === 'gone')
    groups.push({
      reason: 'gone',
      text: counted(t, 'delivery.gone', gone),
      rows: listed.map((output) => ({ key: `${output.type}/${output.docId}/${output.locale}`, path: output.path })),
      more: gone - listed.length,
    })
  }
  return groups
}
