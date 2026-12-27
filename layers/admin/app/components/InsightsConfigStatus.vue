<script setup lang="ts">
import { computed } from 'vue'
import type { InsightsConfigVariable } from '#kestrel-admin/types/api'
import { configSourceLabel } from '../utils/insights-format'
import type { ConfigCategory } from '../utils/insights-config'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ variable: InsightsConfigVariable; category: ConfigCategory }>()
const { t } = useT()

const label = computed(() => {
  if (props.category === 'notOk') return t('insights.config.statusMissing')
  if (props.category === 'default')
    return props.variable.source === undefined
      ? t('insights.config.statusDefault')
      : t('insights.config.statusDefaultFrom', { source: configSourceLabel(props.variable.source, t) })
  return props.variable.set ? t('insights.config.statusOk') : t('insights.config.statusEmpty')
})

const variant = computed(() =>
  props.category === 'notOk'
    ? 'danger'
    : props.category === 'default'
      ? 'muted'
      : props.variable.set
        ? 'success'
        : 'muted',
)
</script>

<template>
  <KestrelUiBadge :variant="variant" :icon="category === 'default' ? 'refresh' : undefined">{{ label }}</KestrelUiBadge>
</template>
