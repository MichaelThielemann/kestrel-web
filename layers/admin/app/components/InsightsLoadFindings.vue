<script setup lang="ts">
import type { InsightsGroupStats, InsightsLoad } from '#kestrel-admin/types/api'
import type { FailureParts } from '../utils/display-text'
import { useT } from '#kestrel-admin/composables/useT'
import { formatMemory, formatMs, formatShare } from '#kestrel-admin/utils/insights-format'
import { currentSample, loadFindings, type LoadFinding } from '#kestrel-admin/utils/insights-load'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const props = defineProps<{ load: InsightsLoad; groups: readonly InsightsGroupStats[]; now: number | null }>()

const { t, lang } = useT()

const plural = (key: string, count: number, more: Record<string, string> = {}): string => t(`${key}_${pluralRule(lang.value, count)}`, { count, ...more })

function wordsOf(finding: LoadFinding): { title: string; text: FailureParts } {
  const places = { pipelines: t('insights.colPipelines'), steps: t('insights.colSteps'), groups: t('insights.groups.title') }
  const say = (key: string, values: Record<string, string | number>) => t(`insights.load.finding.${key}`, { ...places, ...values })
  const title = t(`insights.load.finding.${finding.kind === 'waits' ? 'queue' : finding.kind}Title`)
  switch (finding.kind) {
    case 'memory':
    case 'memoryPeak': {
      const values = { used: formatMemory(finding.bytes, lang.value), limit: formatMemory(finding.limitBytes, lang.value), share: formatShare(finding.bytes / finding.limitBytes, lang.value) }
      return { title, text: { message: say(finding.kind, values), fix: t('insights.load.finding.memoryFix') } }
    }
    case 'groupTimeout':
    case 'groupHold': {
      const { pipeline, group, failed, holdMaxMs } = finding.group
      const message = say(finding.kind, { pipeline, group, count: failed.timeout, time: formatMs(holdMaxMs, lang.value) })
      return { title, text: { message, ...(finding.others > 0 ? { lines: [plural('insights.load.finding.groupOthers', finding.others, places)] } : {}) } }
    }
    case 'waits':
      return { title, text: { message: say('waits', { share: formatShare(finding.share, lang.value) }) } }
    case 'stall':
      return { title, text: { message: say('stall', { minutes: finding.minutes, of: finding.of, time: formatMs(finding.longestMs, lang.value) }) } }
    default:
      return { title, text: { message: say(finding.kind, { minutes: finding.minutes, of: finding.of }) } }
  }
}

const findings = computed(() => loadFindings(props.load, props.groups, props.now).map((finding) => ({ kind: finding.kind, ...wordsOf(finding) })))
</script>

<template>
  <KestrelUiAlert v-if="findings.length > 0" variant="warning" band>
    <template #title>{{ plural('insights.load.over', findings.length) }}</template>
    <ul class="insights-load-findings">
      <li v-for="finding in findings" :key="finding.kind" class="insights-load-findings__one">
        <strong class="insights-load-findings__title">{{ finding.title }}</strong>
        <KestrelUiMessageLines :text="finding.text" />
      </li>
    </ul>
  </KestrelUiAlert>
  <KestrelUiAlert v-else-if="currentSample(load, now)" variant="success" band>{{ t('insights.load.ok') }}</KestrelUiAlert>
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

    &__title {
      display: block;
      font-weight: var(--k-weight-medium);
    }
  }
}
</style>
