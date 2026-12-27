import type { StaleStatus } from '#kestrel-admin/types/api'
import type { IconName } from './icons'
import { counted } from './withheld-messages'

type Translate = (key: string, params?: Record<string, unknown>) => string

/** The counts of the static delivery's re-render backlog the admin words, each with a key for one page and one for several. */
export type StaleCount = 'waiting' | 'failed' | 'unknown' | 'queued' | 'retried' | 'dashboardFailed'

const COUNT_KEYS: Record<StaleCount, { one: string; many: string; param: string }> = {
  waiting: { one: 'delivery.waitingOne', many: 'delivery.waiting', param: 'n' },
  failed: { one: 'delivery.failedRendersOne', many: 'delivery.failedRenders', param: 'n' },
  unknown: { one: 'delivery.unknownOne', many: 'delivery.unknown', param: 'n' },
  queued: { one: 'delivery.queuedOne', many: 'delivery.queued', param: 'marked' },
  retried: { one: 'delivery.retriedOne', many: 'delivery.retried', param: 'retried' },
  dashboardFailed: { one: 'dash.deliveryStaleFailedOne', many: 'dash.deliveryStaleFailed', param: 'n' },
}

/** The sentence for `n` pages of one backlog count, in the singular for exactly one page. */
export function staleCountText(t: Translate, count: StaleCount, n: number): string {
  const keys = COUNT_KEYS[count]
  return t(n === 1 ? keys.one : keys.many, { [keys.param]: n })
}

/** "`done` of `total` pages re-rendered", in the singular for a total of one page. */
export function staleProgressText(t: Translate, progress: { done: number; total: number }): string {
  return t(progress.total === 1 ? 'delivery.progressValueOne' : 'delivery.progressValue', {
    done: progress.done,
    total: progress.total,
  })
}

export interface StaleLine {
  tone: 'waiting' | 'failed' | 'unknown' | 'current'
  icon: IconName
  text: string
}

function upToDateText(t: Translate, status: StaleStatus): string {
  const { redirected, gone } = status.withheld
  return redirected + gone > 0 ? counted(t, 'delivery.upToDateOthers', redirected + gone) : t('delivery.upToDate')
}

/** One line per non-zero count, or a single line saying every page is current. */
export function staleLines(t: Translate, status: StaleStatus): StaleLine[] {
  const lines: StaleLine[] = []
  if (status.stale > 0) lines.push({ tone: 'waiting', icon: 'clock', text: staleCountText(t, 'waiting', status.stale) })
  if (status.failed > 0)
    lines.push({ tone: 'failed', icon: 'circle-x', text: staleCountText(t, 'failed', status.failed) })
  if (status.unknown > 0)
    lines.push({ tone: 'unknown', icon: 'info', text: staleCountText(t, 'unknown', status.unknown) })
  if (lines.length === 0) lines.push({ tone: 'current', icon: 'check', text: upToDateText(t, status) })
  return lines
}

/** One type and language whose pages left the delivery, as the admin words it. */
export interface UndeliveredLine {
  key: string
  text: string
}

/** The status's record of the last change of the delivered types and languages: its time, and one line per type and language with the number of pages taken offline. `null` when that change took none offline. */
export function undeliveredLines(
  t: Translate,
  status: StaleStatus | null,
  names: { type: (type: string) => string; locale: (locale: string) => string },
): UndeliveredLine[] | null {
  const undelivered = status?.undelivered
  if (!undelivered || undelivered.outputs.length === 0) return null
  return undelivered.outputs.map(({ type, locale, count }) => {
    const language = locale === '' ? '' : names.locale(locale)
    return {
      key: `${type}/${locale}`,
      text:
        language === ''
          ? t('delivery.undeliveredType', { type: names.type(type), n: count })
          : t('delivery.undeliveredTypeLocale', { type: names.type(type), language, n: count }),
    }
  })
}

/** The name of a content language in `lang`, else its upper-case code. */
export function languageName(lang: string, locale: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: 'language', fallback: 'none' }).of(locale) ?? locale.toUpperCase()
  } catch {
    return locale.toUpperCase()
  }
}

/**
 * What a polite live region says when the backlog moves from `previous` to `next`: that pages started waiting,
 * that a re-render failed, or how the backlog ended. `null` keeps the last announcement, so a backlog that only
 * shrinks between two polls is not read out again.
 */
export function staleAnnouncement(t: Translate, previous: StaleStatus | null, next: StaleStatus): string | null {
  if (previous === null) return null
  if (next.failed > previous.failed) return staleCountText(t, 'failed', next.failed)
  if (previous.stale === 0 && next.stale > 0) return staleCountText(t, 'waiting', next.stale)
  if (previous.stale > 0 && next.stale === 0)
    return next.failed > 0 ? staleCountText(t, 'failed', next.failed) : upToDateText(t, next)
  return null
}

/** The word and tone of a status pill. */
export interface StatusPill {
  variant: 'success' | 'warning' | 'danger' | 'info' | 'muted'
  text: string
}

/** The one-word state of the re-render backlog: what is wrong first, then what is running, then that every page is current. */
export function staleStatusPill(
  t: Translate,
  status: StaleStatus | null,
  state: { loadError: boolean },
): StatusPill | null {
  if (state.loadError) return { variant: 'danger', text: t('delivery.statusUnavailable') }
  if (status === null) return null
  if (status.failed > 0) return { variant: 'danger', text: t('delivery.statusFailed') }
  if (status.rendering > 0) return { variant: 'info', text: t('delivery.statusRendering') }
  if (status.stale > 0) return { variant: 'warning', text: t('delivery.statusWaiting') }
  if (status.unknown > 0) return { variant: 'muted', text: t('delivery.statusUnknown') }
  return { variant: 'success', text: t('delivery.statusCurrent') }
}
