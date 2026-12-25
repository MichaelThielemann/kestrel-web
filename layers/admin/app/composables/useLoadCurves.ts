import type { InsightsLoad, InsightsLoadSample } from '#kestrel-admin/types/api'
import type { TrendPoint } from '../components/ui/TrendLine.vue'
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
  over?: number
}

/** One curve of the server load with everything it shows in words. */
export interface LoadCurve {
  key: Measure['key']
  label: string
  summary: string
  highest: string
  top: number
  points: TrendPoint[]
  bound?: { value: number; label: string }
  ticks: { top: string; bottom: string; start: string; end: string }
  valueAt: (at: number) => string | null
}

/** The curves of a range and the stretches without a measurement they share; `series` is null before the first sample. */
export function useLoadCurves(load: () => InsightsLoad, range: () => LoadRange, now: () => number | null) {
  const { t } = useT()
  const { lang, formatDate, formatDateMinute, formatTime } = useAdminFormat()

  const series = computed(() => loadSeries(load(), range(), now()))
  const missing = computed(() => (series.value?.gaps ?? []).reduce((sum, gap) => sum + gap.ms, 0))
  const missingText = computed(() => formatStretch(missing.value, lang.value))
  const withinDay = computed(() => series.value !== null && series.value.to - series.value.from < DAY_MS)
  const formatAt = (at: number): string => (withinDay.value ? formatTime(at) : formatDateMinute(at))
  const formatEnd = (at: number): string => (withinDay.value ? formatTime(at) : formatDate(at))

  const measures = computed<Measure[]>(() => {
    const share = (value: number) => formatShare(value, lang.value)
    const memory = (value: number) => formatMemory(value, lang.value)
    const { limitBytes, peakRssBytes } = load()
    return [
      limitBytes === null
        ? { key: 'memory', value: (sample) => sample.rssBytes, format: memory, least: peakRssBytes * 1.25 }
        : { key: 'memory', value: (sample) => sample.rssBytes, format: memory, least: limitBytes, bound: limitBytes * LOAD_BOUNDS.memoryShare },
      { key: 'cpu', value: (sample) => sample.cpuShare, format: share, least: 1 },
      { key: 'loop', value: (sample) => sample.loopShare, format: share, least: 1, bound: LOAD_BOUNDS.loopShare },
      { key: 'held', value: (sample) => sample.groupShare, format: share, least: 1, bound: LOAD_BOUNDS.groupShare, over: minutesOver(load(), range()) },
    ]
  })

  const curves = computed<LoadCurve[]>(() => {
    const shown = series.value
    const last = shown?.points.at(-1)
    if (!shown || !last) return []
    const { from, to, points, gaps } = shown
    return measures.value.map(({ key, value, format, least, bound, over }) => {
      const highest = Math.max(...points.map(({ sample }) => value(sample)))
      const top = Math.max(least, highest)
      const summary = [t('insights.load.summary', { from: formatAt(from), to: formatAt(to), last: format(value(last.sample)), highest: format(highest) })]
      if (bound !== undefined) summary.push(t('insights.load.summaryBound', { bound: format(bound) }))
      if (gaps.length > 0) summary.push(t('insights.load.summaryGaps', { time: missingText.value }))
      return {
        key,
        label: t(`insights.load.${key}`),
        summary: summary.join(', '),
        highest: over ? t('insights.load.highestOver', { value: format(highest), count: over }) : t('insights.load.highest', { value: format(highest) }),
        top,
        points: points.map((point) => ({ from: point.from, at: point.sample.at, value: value(point.sample) })),
        ...(bound === undefined ? {} : { bound: { value: bound, label: format(bound) } }),
        ticks: { top: format(top), bottom: '0', start: formatEnd(from), end: formatEnd(to) },
        valueAt: (at) => {
          const point = points.find(({ sample }) => sample.at === at)
          return point === undefined ? null : `${formatAt(at)} · ${format(value(point.sample))}`
        },
      }
    })
  })

  return { series, curves, missing, missingText, formatAt }
}
