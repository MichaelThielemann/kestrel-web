import type { DeliveryEntry, StaleStatus, TypeStatus } from '#kestrel-admin/types/api'
import { deliveryReference } from './delivery-reference'

type Translate = (key: string, params?: Record<string, unknown>) => string

/** What the editor says about a delivery: its word, the detail and, for a failed re-render, the reference to look it up with. */
export interface WithheldStatus {
  word: string
  detail: string
  reference?: string
}

/**
 * What the editor says about a page whose address is not shown as a page. The detail follows whether the last
 * rendered file is still at the address; while a re-render waits it says so, and after one failed it adds that.
 */
export function withheldStatus(
  t: Translate,
  entry: DeliveryEntry,
  withheld: NonNullable<DeliveryEntry['withheld']>,
): WithheldStatus {
  if (entry.stale && !entry.staleFailed) {
    return {
      word: t('editorStatus.word.waiting'),
      detail: t(
        withheld.reason === 'gone' ? 'editorStatus.delivery.goneWaiting' : 'editorStatus.delivery.redirectedWaiting',
      ),
    }
  }
  const path = entry.path ?? ''
  const word = t(withheld.reason === 'gone' ? 'editorStatus.word.gone' : 'editorStatus.word.redirected')
  const detail =
    withheld.reason === 'gone'
      ? t('editorStatus.live.gone', { path })
      : t(withheld.filesKept ? 'editorStatus.live.redirectedKept' : 'editorStatus.live.redirectedRemoved', {
          path,
          target: withheld.target,
        })
  if (!entry.staleFailed) return { word, detail }
  const reference = deliveryReference(entry.staleError)
  return {
    word,
    detail: `${detail} ${t('editorStatus.delivery.staleFailed')}`,
    ...(reference === undefined ? {} : { reference }),
  }
}

/** One listed address of a group; `target` for a redirected one, `note` where the addresses of the group differ in what happened to their file, `visitors` where they differ in what visitors see. */
export interface WithheldRow {
  key: string
  path: string
  to?: string
  target?: string
  note?: string
  visitors?: string
}

/** The addresses withheld for one reason: the sentence about all of them, the listed ones and how many more there are. */
export interface WithheldGroup {
  reason: 'redirected' | 'gone'
  text: string
  rows: WithheldRow[]
  more: number
}

/** The editor of the entry behind an output, for who may open its type. */
export function entryLink(
  output: { type: string; docId: string; locale: string },
  canOpen: (type: string) => boolean,
): string | undefined {
  if (!canOpen(output.type)) return undefined
  return `/admin/${output.type}/${output.docId}${output.locale === '' ? '' : `?locale=${output.locale}`}`
}

/** A row for each page llms-full.txt lists without its text. */
export function withoutTextRows(
  pages: TypeStatus['withoutText']['outputs'],
  canOpen: (type: string) => boolean,
): WithheldRow[] {
  return pages.map((page) => ({
    key: `${page.type}/${page.docId}/${page.locale}`,
    path: page.path,
    to: entryLink(page, canOpen),
  }))
}

/** The sentence under `key` for `n` pages, taking the key ending in `One` for exactly one. */
export function counted(t: Translate, key: string, n: number): string {
  return t(n === 1 ? `${key}One` : key, { n })
}

/**
 * One group per reason that has addresses. The sentence about redirected addresses says their files stayed or are
 * not delivered when that holds for every one of them, else each row says it; addresses beyond the `outputs` listed per
 * type are taken to follow the current setting.
 */
export function withheldGroups(
  t: Translate,
  status: StaleStatus | null,
  outputs: TypeStatus['withheld']['outputs'],
  canOpen: (type: string) => boolean,
): WithheldGroup[] {
  if (!status) return []
  const { redirected, gone, redirectedFiles } = status.withheld
  const groups: WithheldGroup[] = []
  if (redirected > 0) {
    const listed = outputs.flatMap((output) => (output.reason === 'redirected' ? [output] : []))
    const kept = new Set(listed.map((output) => output.filesKept))
    if (listed.length < redirected) kept.add(redirectedFiles === 'keep')
    const mixed = kept.size > 1
    const key = mixed
      ? 'delivery.redirectedMixed'
      : kept.has(true)
        ? 'delivery.redirectedKept'
        : 'delivery.redirectedRemoved'
    groups.push({
      reason: 'redirected',
      text: counted(t, key, redirected),
      rows: listed.map((output): WithheldRow => {
        const row: WithheldRow = {
          key: `${output.type}/${output.docId}/${output.locale}`,
          path: output.path,
          to: entryLink(output, canOpen),
          target: output.target,
        }
        if (mixed) row.note = t(output.filesKept ? 'delivery.fileKept' : 'delivery.fileNone')
        return row
      }),
      more: listed.length > 0 ? redirected - listed.length : 0,
    })
  }
  if (gone > 0) {
    const listed = outputs.filter((output) => output.reason === 'gone')
    groups.push({
      reason: 'gone',
      text: counted(t, 'delivery.gone', gone),
      rows: listed.map((output) => ({
        key: `${output.type}/${output.docId}/${output.locale}`,
        path: output.path,
        to: entryLink(output, canOpen),
      })),
      more: listed.length > 0 ? gone - listed.length : 0,
    })
  }
  return groups
}
