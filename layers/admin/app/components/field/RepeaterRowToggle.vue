<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '../ui/Button.vue'
import UiIcon from '../ui/Icon.vue'
import UiTooltip from '../ui/Tooltip.vue'
import { useRowPartText } from '../../composables/useRowPartText'
import { noticeIcon } from '../../utils/notice-icon'
import type { RowPart } from '../../utils/row-title'
import { useT } from '#kestrel-admin/composables/useT'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'

const props = defineProps<{
  index: number
  heading: string
  summary: RowPart | null
  locale: string
  open: boolean
  controls: string
  invalid?: boolean
  note?: boolean
}>()
const emit = defineEmits<{ toggle: [] }>()

const { t } = useT()
const position = computed(() => t('field.repeater.item_label', { n: props.index + 1 }))
const title = computed(() => props.heading || position.value)
const summaryText = useRowPartText(() => props.summary, () => props.locale)

const titleEl = ref<HTMLElement | null>(null)
const titleClipped = useTruncated(titleEl, () => title.value)
const summaryEl = ref<HTMLElement | null>(null)
const summaryClipped = useTruncated(summaryEl, () => summaryText.value)
const tipLines = computed(() => [titleClipped.value ? title.value : '', summaryClipped.value ? summaryText.value : ''].filter(Boolean))
</script>

<template>
  <UiTooltip side="bottom" :disabled="tipLines.length === 0">
    <UiButton variant="bare" class="ui-repeater__toggle" :aria-expanded="open" :aria-controls="controls" @click="emit('toggle')">
      <UiIcon :name="open ? 'chevron-down' : 'chevron-right'" :size="16" />
      <span v-if="heading" class="ui-repeater__position">{{ position }}</span>
      <span ref="titleEl" class="ui-repeater__title">{{ title }}</span>
      <span v-if="summaryText" ref="summaryEl" class="ui-repeater__summary">{{ summaryText }}</span>
      <span v-if="invalid" class="ui-repeater__marker ui-repeater__marker--error">
        <UiIcon :name="noticeIcon.error" :size="14" /><span class="ui-repeater__marker-text">{{ t('field.repeater.row_error') }}</span>
      </span>
      <span v-else-if="note" class="ui-repeater__marker ui-repeater__marker--note">
        <UiIcon :name="noticeIcon.warning" :size="14" /><span class="ui-repeater__marker-text">{{ t('field.repeater.row_note') }}</span>
      </span>
    </UiButton>
    <template #content><span v-for="line in tipLines" :key="line" class="ui-repeater__tip-line">{{ line }}</span></template>
  </UiTooltip>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-repeater {
    &__toggle {
      display: flex;
      flex: 1 1 auto;
      align-items: center;
      gap: var(--k-space-4);
      min-inline-size: 0;
      block-size: var(--k-h-row);
      padding: 0 var(--k-space-4);
      border: 0;
      border-radius: var(--k-radius-md);
      background: transparent;
      color: var(--k-text);
      font: inherit;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      text-align: start;
      cursor: pointer;

      > .ui-icon { flex: none; }

      @include mixins.hover {
        background: var(--k-bg-subtle);
      }
    }

    &__title,
    &__summary {
      flex: 0 1 auto;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &__summary {
      margin-inline-start: var(--k-space-4);
      font-weight: var(--k-weight-regular);
      color: var(--k-text-muted);
    }

    &__tip-line {
      display: block;
      overflow-wrap: anywhere;
    }

    &__marker {
      display: flex;
      flex: none;

      &--error { color: var(--k-danger-text); }
      &--note { color: var(--k-warning-icon); }
    }

    &__position,
    &__marker-text {
      @include mixins.sr-only;
    }
  }
}
</style>
