<script setup lang="ts">
import { computed } from 'vue'
import type { InsightsConfigVariable } from '#kestrel-admin/types/api'
import { configSourceLabel, effectiveConfigStatus } from '../utils/insights-format'
import { useT } from '#kestrel-admin/composables/useT'
import UiTableScroll from './ui/TableScroll.vue'

const props = withDefaults(defineProps<{ variables: InsightsConfigVariable[], labelledBy?: string, scroll?: boolean }>(), { scroll: true })
const { t } = useT()

function statusVariant(v: InsightsConfigVariable): 'success' | 'info' | 'danger' | 'muted' {
  const status = effectiveConfigStatus(v)
  if (status === 'set') return 'success'
  if (status === 'default') return 'info'
  return v.required ? 'danger' : 'muted'
}

function statusLabel(v: InsightsConfigVariable): string {
  const status = effectiveConfigStatus(v)
  if (status === 'set') return t('insights.set')
  if (status === 'default') return v.source === undefined ? t('insights.default') : t('insights.defaultFromSource', { source: configSourceLabel(v.source, t) })
  return t('insights.notSet')
}

function statusHint(v: InsightsConfigVariable): string | undefined {
  if (effectiveConfigStatus(v) !== 'default') return undefined
  return v.source === undefined ? t('insights.defaultHint') : t('insights.defaultHintFromSource', { source: configSourceLabel(v.source, t) })
}

const WRAPPING_TYPES = new Set(['object', 'array', 'record', 'union', 'unknown'])

function valueClass(v: InsightsConfigVariable): string | undefined {
  return WRAPPING_TYPES.has(v.type) ? 'insights-config__value--wrap' : undefined
}

const regionLabel = computed(() => (props.labelledBy === undefined ? t('insights.configScrollRegion') : undefined))
const wrapper = computed(() => (props.scroll
  ? { label: t('insights.configScrollRegion') }
  : { 'class': 'insights-config__scroll', 'role': 'region', 'tabindex': 0, 'aria-labelledby': props.labelledBy, 'aria-label': regionLabel.value }))
</script>

<template>
  <div class="insights-config">
    <div v-if="variables.length === 0" class="insights-config__empty">{{ t('insights.noVariables') }}</div>
    <component :is="scroll ? UiTableScroll : 'div'" v-else v-bind="wrapper">
      <KestrelUiTable class="insights-table" stack :sticky="scroll" :aria-labelledby="labelledBy">
        <template #head>
          <th scope="col" class="insights-config__col-path">{{ t('insights.colVariable') }}</th>
          <th scope="col" class="insights-config__col-type">{{ t('insights.colType') }}</th>
          <th scope="col" class="insights-config__col-required">{{ t('insights.colRequired') }}</th>
          <th scope="col">{{ t('insights.colValue') }}</th>
          <th scope="col" class="insights-config__col-default">{{ t('insights.colDefault') }}</th>
          <th scope="col" class="insights-config__col-status">{{ t('insights.colStatus') }}</th>
        </template>
        <template #body>
          <tr v-for="v in variables" :key="v.path">
            <td class="insights-config__path"><KestrelUiCode plain><KestrelInsightsName :name="v.path" /></KestrelUiCode></td>
            <td class="insights-config__nowrap">{{ v.type }}</td>
            <td class="insights-config__nowrap">{{ v.required ? t('insights.required') : t('insights.optional') }}</td>
            <td class="insights-config__value" :class="valueClass(v)"><KestrelInsightsConfigValue :variable="v" /></td>
            <td class="insights-config__value" :class="valueClass(v)"><KestrelInsightsConfigValue :variable="v" field="default" /></td>
            <td class="insights-config__status">
              <KestrelUiTooltip touch :disabled="!statusHint(v)">
                <KestrelUiBadge :variant="statusVariant(v)" :dot="statusVariant(v) !== 'danger'" :tabindex="statusHint(v) ? 0 : undefined">{{ statusLabel(v) }}</KestrelUiBadge>
                <template #content>{{ statusHint(v) }}</template>
              </KestrelUiTooltip>
            </td>
          </tr>
        </template>
      </KestrelUiTable>
    </component>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-config {
    &__col-path {
      width: 22%;
    }
    &__col-type {
      width: 7rem;
    }
    &__col-required {
      width: 7rem;
    }
    &__col-default {
      width: 18%;
    }
    &__col-status {
      width: 10rem;
      white-space: nowrap;
    }

    &__path,
    &__nowrap,
    &__status {
      white-space: nowrap;
    }

    &__scroll {
      max-width: 100%;
      overflow-x: auto;
      overflow-y: hidden;

      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: calc(-1 * var(--k-focus-width));
      }
    }

    &__value--wrap {
      min-width: 14rem;

      .insights-value__text {
        display: inline-block;
        max-width: 40ch;
        overflow: visible;
        white-space: normal;
        overflow-wrap: break-word;
        text-overflow: clip;
      }
    }

    &__empty {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
  }
}
</style>
