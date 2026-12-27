import type { ApiErrorDetails, ReferenceTo, ReferrersManyAnswer } from '#kestrel-admin/types/api'
import type { ApiClient, Translate } from '../actions/types'
import type { ApiRoute } from './capabilities'
import { formatCount } from './count-format'
import { inBlocks } from './in-blocks'
import { uniquePages } from './media-removal'
import { pluralRule } from './validation-text'

/** The records that refer to the target of a refused request, as the answer's structured `details.referrers` names them. */
export function referrersOf(details: ApiErrorDetails | undefined): ReferenceTo[] {
  const referrers = details?.referrers
  if (!Array.isArray(referrers)) return []
  return referrers.map((r) => ({ type: r.type, id: r.id, fields: r.fields ?? [] }))
}

/** What uses one document or file: the entries the account may read, and how many there are in all, `hidden` of them out of its sight. */
export interface ReferrersRead {
  refs: ReferenceTo[]
  total: number
  hidden: number
}

/** What a row says about its uses beside the entries it names: how many more the account may not read, or how many there are when it names none. */
export function usesBeside(
  t: Translate,
  lang: string,
  { refs, total, hidden }: { refs: readonly unknown[]; total: number; hidden: number },
): string | undefined {
  if (total === 0) return undefined
  if (refs.length === 0)
    return `${t(`error.referenced_${pluralRule(lang, total)}`, { n: formatCount(total, lang) })}${hidden === total ? ` ${t('list.deleteUsedUnread')}` : ''}`
  return hidden === 0
    ? undefined
    : t(`list.deleteUsedHidden_${pluralRule(lang, hidden)}`, { n: formatCount(hidden, lang) })
}

/** What uses each of `ids`, asked in one request per block of 200. Rejects with the error of a request that failed or that `signal` stopped. */
export async function readReferrers(
  api: ApiClient,
  route: ApiRoute,
  ids: readonly string[],
  signal?: AbortSignal,
): Promise<Map<string, ReferrersRead>> {
  const found = new Map<string, ReferrersRead>()
  for (const block of inBlocks(ids)) {
    const { referrers, total, hidden } = await api<ReferrersManyAnswer>(route, {
      query: { ids: block.join(',') },
      ...(signal === undefined ? {} : { signal }),
    })
    for (const id of block) {
      const refs = uniquePages(referrers[id] ?? [])
      found.set(id, { refs, total: total?.[id] ?? refs.length, hidden: hidden?.[id] ?? 0 })
    }
  }
  return found
}
