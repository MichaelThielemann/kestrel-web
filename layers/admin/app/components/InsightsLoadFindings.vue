<script setup lang="ts">
import type { InsightsGroupStats, InsightsLoad, InsightsPipeline } from '#kestrel-admin/types/api'
import type { FailureParts } from '../utils/display-text'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import { humanizeRelativeTime } from '#kestrel-admin/utils/humanize'
import { formatMemory, formatMs, formatShare } from '#kestrel-admin/utils/insights-format'
import {
  currentSample,
  liveRowKey,
  loadFindings,
  type LiveCounters,
  type LoadFinding,
} from '#kestrel-admin/utils/insights-load'
import { joinLinked, linkedText, type LinkedText } from '#kestrel-admin/utils/linked-text'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const props = defineProps<{
  load: InsightsLoad
  counters: LiveCounters
  pipelines: readonly InsightsPipeline[]
  now: number | null
  complete: boolean
  loadFailed: boolean
  oldCountersAt: number | null
}>()
const emit = defineEmits<{ show: [row: string] }>()

const { t, lang } = useT()
const { formatTime } = useAdminFormat()

const time = (ms: number): string => formatMs(ms, lang.value)
const plural = (key: string, count: number): string => `${key}_${pluralRule(lang.value, count)}`
const say = (
  key: string,
  values: Record<string, string | number> = {},
  links?: Parameters<typeof linkedText>[3],
): LinkedText => linkedText(t, `insights.load.finding.${key}`, values, links)
const groupLink = (group: InsightsGroupStats) => ({
  label: t('insights.load.finding.groupName', { pipeline: group.pipeline, group: group.group }),
  pointer: liveRowKey.group(group),
})
const longestGroup = (group: InsightsGroupStats | null): LinkedText[] =>
  group ? [say('longestGroup', { time: time(group.holdMaxMs) }, { group: groupLink(group) })] : []

function sentencesOf(finding: LoadFinding): LinkedText[] {
  switch (finding.kind) {
    case 'memory':
    case 'memoryPeak':
      return [
        say(finding.kind, {
          used: formatMemory(finding.bytes, lang.value),
          limit: formatMemory(finding.limitBytes, lang.value),
          share: formatShare(finding.bytes / finding.limitBytes, lang.value),
        }),
      ]
    case 'abortedGroups': {
      const { count, lastAt, group, step } = finding
      return [
        say(plural('abortedGroups', count), { count, time: formatTime(lastAt) }),
        ...(group ? [say('mostAborted', {}, { group: groupLink(group) })] : []),
        ...(step
          ? [
              say(
                'slowestStepOf',
                { time: time(step.maxMs) },
                { step: { label: step.step, pointer: liveRowKey.step(step) } },
              ),
            ]
          : []),
      ]
    }
    case 'timedOutCalls':
      return [
        say(plural('timedOutCalls', finding.count), { count: finding.count, time: formatTime(finding.lastAt) }),
        ...longestGroup(finding.group),
      ]
    case 'loop': {
      const { pipeline, minutes, of } = finding
      return [
        say('loop', { minutes, of }),
        ...(pipeline
          ? [
              say(
                'slowestPipeline',
                { time: time(pipeline.maxMs) },
                { pipeline: { label: pipeline.name, pointer: liveRowKey.pipeline(pipeline) } },
              ),
            ]
          : []),
      ]
    }
    case 'stall': {
      const { step, minutes, of, longestMs } = finding
      return [
        say('stall', { minutes, of, time: time(longestMs) }),
        ...(step
          ? [
              say(
                'slowestStep',
                { pipeline: step.pipeline, time: time(step.maxMs) },
                { step: { label: step.step, pointer: liveRowKey.step(step) } },
              ),
            ]
          : []),
      ]
    }
    case 'queue':
      return [say('queue', { minutes: finding.minutes, of: finding.of }), ...longestGroup(finding.group)]
  }
}

function textOf(finding: LoadFinding): FailureParts {
  const text = joinLinked(sentencesOf(finding))
  if (finding.kind === 'memory' || finding.kind === 'memoryPeak')
    return { ...text, fix: t('insights.load.finding.memoryFix') }
  if (finding.kind !== 'abortedGroups' || finding.others === 0) return text
  return {
    ...text,
    lines: [
      t(plural('insights.load.finding.groupOthers', finding.others), {
        count: finding.others,
        groups: t('insights.groups.title'),
      }),
    ],
  }
}

const findings = computed(() =>
  loadFindings(props.load, props.counters, props.now, props.pipelines).map((finding) => ({
    kind: finding.kind,
    title: t(`insights.load.finding.${finding.kind}Title`),
    text: textOf(finding),
  })),
)
const current = computed(() => currentSample(props.load, props.now))
const clear = computed(() => findings.value.length === 0 && props.complete && current.value !== null)
const old = computed(() => {
  if (props.now === null) return null
  const last = props.load.recent.at(-1)
  if (!props.loadFailed && current.value === null && last !== undefined)
    return { key: 'stale', at: last.at, now: props.now }
  return props.oldCountersAt === null ? null : { key: 'countersStale', at: props.oldCountersAt, now: props.now }
})
const title = computed(() => {
  const failures = findings.value.filter(({ kind }) => kind === 'abortedGroups' || kind === 'timedOutCalls').length
  const count = findings.value.length - failures
  if (count === 0) return t('insights.load.failed')
  const over = t(plural('insights.load.over', count), { count })
  return failures === 0 ? over : t('insights.load.overAndFailed', { over })
})

const spoken = ref('')
const subject = computed(() =>
  [
    ...(clear.value ? ['clear'] : []),
    ...(old.value === null ? [] : [old.value.key]),
    ...findings.value.map(({ kind }) => (kind === 'memoryPeak' ? 'memory' : kind)),
  ].join(' '),
)
function speak() {
  const lines = [
    ...(clear.value ? [t('insights.load.ok')] : []),
    ...(old.value === null ? [] : [t(`insights.load.${old.value.key}Spoken`)]),
    ...(findings.value.length === 0
      ? []
      : [`${title.value}: ${findings.value.map((finding) => finding.title).join('. ')}`]),
  ]
  spoken.value = lines.join(' ')
}
onMounted(speak)
watch(subject, speak)
</script>

<template>
  <KestrelUiLiveStatus :message="spoken" />
  <KestrelUiAlert v-if="old !== null" variant="info" live="off" band>{{
    t(`insights.load.${old.key}Since`, { time: humanizeRelativeTime(old.at, lang, old.now) })
  }}</KestrelUiAlert>
  <KestrelUiAlert v-if="findings.length > 0" variant="warning" live="off" band>
    <template #title>{{ title }}</template>
    <ul class="insights-load-findings">
      <li v-for="finding in findings" :key="finding.kind" class="insights-load-findings__one">
        <strong class="insights-load-findings__title">{{ finding.title }}</strong>
        <KestrelUiMessageLines :text="finding.text" link-places @place="emit('show', $event)" />
      </li>
    </ul>
  </KestrelUiAlert>
  <KestrelUiAlert v-else-if="clear" variant="success" live="off" band>{{ t('insights.load.ok') }}</KestrelUiAlert>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-load-findings {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);
    margin: 0;
    padding: 0;
    list-style: none;

    &__one {
      overflow-wrap: anywhere;
    }

    &__title {
      display: block;
      font-weight: var(--k-weight-semibold);
    }
  }
}
</style>
