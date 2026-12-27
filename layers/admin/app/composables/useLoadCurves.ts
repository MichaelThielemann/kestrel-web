import type { InsightsLoad, InsightsLoadSample } from '#kestrel-admin/types/api'
import type { TrendLevel, TrendPoint } from '../components/ui/TrendLine.vue'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import { formatMemory, formatShare, formatStretch } from '#kestrel-admin/utils/insights-format'
import { LOAD_BOUNDS, loadSeries, minutesOver, type LoadRange } from '#kestrel-admin/utils/insights-load'

const DAY_MS = 24 * 60 * 60_000

interface Measure {
  key: 'memory' | 'cpu' | 'loop' | 'held'
  value: (sample: InsightsLoadSample) => number
  format: (value: number) => string
  least: number
  bound?: number
  limit?: number
  share: boolean
}

/** One curve of the server load with everything it shows in words. */
export interface LoadCurve {
  key: Measure['key']
  label: string
  summary: string
  highest: string
  top: number
  points: TrendPoint[]
  bound?: TrendLevel
  limit?: TrendLevel
  ticks: { top: string; bottom: string; start: string; end: string }
  valueAt: (at: number) => string | null
}

/** The curves of a range and the stretches without a measurement they share; `series` is null before the first sample. */
export function useLoadCurves(
  load: () => InsightsLoad | null,
  range: () => LoadRange,
  now: () => number | null,
  startedAt: () => number | null,
) {
  const { t } = useT()
  const { lang, formatDate, formatDateMinute, formatTime } = useAdminFormat()

  const series = computed(() => {
    const read = load()
    return read && loadSeries(read, range(), now(), startedAt())
  })
  const missing = computed(() => (series.value?.gaps ?? []).reduce((sum, gap) => sum + gap.ms, 0))
  const missingText = computed(() => formatStretch(missing.value, lang.value))
  const withinDay = computed(() => series.value !== null && series.value.to - series.value.from < DAY_MS)
  const formatAt = (at: number): string => (withinDay.value ? formatTime(at) : formatDateMinute(at))
  const formatEnd = (at: number): string => (withinDay.value ? formatTime(at) : formatDate(at))

  const measuresOf = ({ limitBytes, peakRssBytes }: InsightsLoad): Measure[] => {
    const share = (value: number) => formatShare(value, lang.value)
    const memory = (value: number) => formatMemory(value, lang.value)
    return [
      limitBytes === null
        ? {
            key: 'memory',
            value: (sample) => sample.rssBytes,
            format: memory,
            least: peakRssBytes * 1.25,
            share: false,
          }
        : {
            key: 'memory',
            value: (sample) => sample.rssBytes,
            format: memory,
            least: limitBytes,
            bound: limitBytes * LOAD_BOUNDS.memoryShare,
            limit: limitBytes,
            share: false,
          },
      { key: 'cpu', value: (sample) => sample.cpuShare, format: share, least: 1, share: true },
      {
        key: 'loop',
        value: (sample) => sample.loopShare,
        format: share,
        least: 1,
        bound: LOAD_BOUNDS.loopShare,
        share: true,
      },
      {
        key: 'held',
        value: (sample) => sample.groupShare,
        format: share,
        least: 1,
        bound: LOAD_BOUNDS.groupShare,
        share: true,
      },
    ]
  }

  const curves = computed<LoadCurve[]>(() => {
    const read = load()
    const shown = series.value
    const last = shown?.points.at(-1)
    if (!read || !shown || !last) return []
    const { from, to, points, gaps, mergedMs } = shown
    return measuresOf(read).map(({ key, value, format, least, bound, limit, share }) => {
      const averaged = share && mergedMs !== null
      const highest = Math.max(...points.map(({ sample }) => value(sample)))
      const top = Math.max(least, highest)
      const highestText = t(averaged ? 'insights.load.highestAverage' : 'insights.load.highest', {
        value: format(highest),
      })
      const over = key === 'cpu' ? null : minutesOver(read, range(), key)
      const summary = [
        t(averaged ? 'insights.load.summaryAverage' : 'insights.load.summary', {
          from: formatAt(from),
          to: formatAt(to),
          last: format(value(last.sample)),
          highest: format(highest),
        }),
      ]
      if (bound !== undefined) summary.push(t('insights.load.summaryBound', { bound: format(bound) }))
      if (limit !== undefined) summary.push(t('insights.load.summaryLimit', { limit: format(limit) }))
      if (gaps.length > 0) summary.push(t('insights.load.summaryGaps', { time: missingText.value }))
      return {
        key,
        label: t(`insights.load.${key}`),
        summary: summary.join(', '),
        highest: over ? `${highestText}, ${t('insights.load.minutesOver', { count: over })}` : highestText,
        top,
        points: points.map((point) => ({ from: point.from, at: point.at, value: value(point.sample) })),
        ...(bound === undefined ? {} : { bound: { value: bound, label: format(bound) } }),
        ...(limit === undefined ? {} : { limit: { value: limit, label: format(limit) } }),
        ticks: { top: format(top), bottom: '0', start: formatEnd(from), end: formatEnd(to) },
        valueAt: (at) => {
          const point = points.find((entry) => entry.at === at)
          if (point === undefined) return null
          const text = format(value(point.sample))
          return `${formatAt(at)} · ${averaged ? t('insights.load.average', { value: text }) : text}`
        },
      }
    })
  })

  return { series, curves, missing, missingText, formatAt }
}
