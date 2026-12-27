<script setup lang="ts">
import { computed, ref } from 'vue'
import type { InsightsConfigVariable } from '#kestrel-admin/types/api'
import { configDefaultText, configValueText, isConfigRedacted } from '#kestrel-admin/utils/insights-format'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import { useOverflowing } from '#kestrel-admin/composables/useOverflowing'

const COPY_MIN_LENGTH = 24
const WHOLE_PART_MAX = 24

const props = withDefaults(
  defineProps<{ variable: InsightsConfigVariable; field?: 'value' | 'default' | 'effective'; clamp?: boolean }>(),
  { field: 'value', clamp: false },
)

const { t } = useT()
const toast = useToast()

const redacted = computed(() => isConfigRedacted(props.variable))
const text = computed(() => {
  if (props.field === 'default') return configDefaultText(props.variable)
  if (props.field === 'effective') return configValueText(props.variable) ?? configDefaultText(props.variable)
  return configValueText(props.variable)
})
const PART_ENDS = /(?<=,)|(?<=:)(?!\/\/)|(?<=[^":/]\/)|(?<=\.)(?!\d)/
const parts = computed(() =>
  (text.value ?? '').split(PART_ENDS).map((part) => ({ text: part, solid: !/\s/.test(part) })),
)
const textEl = ref<HTMLElement | null>(null)
const expanded = ref(false)
const oneLine = computed(() => props.clamp && !expanded.value)
const clipped = useOverflowing(textEl)
const expandable = computed(() => props.clamp && (clipped.value || expanded.value))
const copyable = computed(() => expandable.value || (text.value !== null && text.value.length >= COPY_MIN_LENGTH))

async function copy(value: string): Promise<void> {
  if (typeof navigator.clipboard?.writeText !== 'function') {
    toast.error(t('insights.valueCopyFailed'))
    return
  }
  try {
    await navigator.clipboard.writeText(value)
    toast.success(t('insights.valueCopied'))
  } catch {
    toast.error(t('insights.valueCopyFailed'))
  }
}

function onCopy(): void {
  const value = text.value
  if (value !== null) void copy(value)
}
</script>

<template>
  <span v-if="redacted" class="insights-value insights-value--redacted">
    <KestrelUiIcon name="lock" :size="13" />
    <span>{{ t('insights.redacted') }}</span>
  </span>
  <KestrelUiEmptyText v-else-if="text === null" as="span" />
  <span v-else class="insights-value">
    <span ref="textEl" class="insights-value__text" :class="{ 'insights-value__text--clamp': oneLine }"
      ><template v-for="(part, i) in parts" :key="i"
        ><span
          class="insights-value__part"
          :class="{
            'insights-value__part--whole': clamp && part.text.length <= WHOLE_PART_MAX,
            'insights-value__part--solid': part.solid && !oneLine,
          }"
          ><KestrelUiBreakableText :text="part.text" :breaks="!oneLine" /></span
        ><wbr v-if="i < parts.length - 1 && !oneLine" /></template
    ></span>
    <KestrelUiButton
      v-if="expandable"
      variant="icon"
      size="sm"
      :icon="expanded ? 'chevron-up' : 'chevron-down'"
      :aria-expanded="expanded"
      :aria-label="t(expanded ? 'insights.collapseValue' : 'insights.expandValue', { path: variable.path })"
      @click="expanded = !expanded"
    />
    <KestrelUiButton
      v-if="copyable"
      variant="icon"
      size="sm"
      icon="copy"
      :aria-label="t('insights.copyValue', { path: variable.path })"
      @click="onCopy"
    />
  </span>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-value {
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
    max-width: 100%;

    &:has([aria-expanded='true']) {
      align-items: flex-start;
    }

    &--redacted {
      color: var(--k-text-secondary);
    }

    &__text {
      display: inline-block;
      flex: 0 1 auto;
      min-width: 0;
      max-width: 100%;
      overflow-wrap: anywhere;
      vertical-align: bottom;
      font-family: var(--k-font-mono);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__part--whole {
      white-space: nowrap;
    }

    &__part--solid {
      display: inline-block;
      max-inline-size: 100%;
    }

    &__text--clamp {
      display: block;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      overflow-wrap: normal;
    }
  }
}
</style>
