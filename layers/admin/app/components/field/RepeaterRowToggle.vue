<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '../ui/Button.vue'
import UiIcon from '../ui/Icon.vue'
import UiTooltip from '../ui/Tooltip.vue'
import { noticeIcon } from '../../utils/notice-icon'
import { useT } from '#kestrel-admin/composables/useT'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'

const props = defineProps<{
  index: number
  heading: string
  summary: string
  note?: string
  open: boolean
  controls: string
  invalid?: boolean
  narrow?: boolean
}>()
const emit = defineEmits<{ toggle: [] }>()

const { t } = useT()
const position = computed(() => t('field.repeater.item_label', { n: props.index + 1 }))
const title = computed(() => props.heading || position.value)
const words = computed(() => [title.value, props.summary].filter(Boolean).join(' '))

const lineEl = ref<HTMLElement | null>(null)
const titleEl = ref<HTMLElement | null>(null)
const summaryEl = ref<HTMLElement | null>(null)
const lineClipped = useTruncated(lineEl, () => words.value, { lines: true })
const titleClipped = useTruncated(titleEl, () => title.value)
const summaryClipped = useTruncated(summaryEl, () => props.summary)
const tipLines = computed(() => [
  titleClipped.value || lineClipped.value ? title.value : '',
  summaryClipped.value || lineClipped.value ? props.summary : '',
].filter(Boolean))
</script>

<template>
  <UiTooltip side="bottom" :disabled="tipLines.length === 0">
    <UiButton variant="bare" class="ui-repeater__toggle" :class="{ 'ui-repeater__toggle--narrow': narrow }" :aria-expanded="open" :aria-controls="controls" @click="emit('toggle')">
      <UiIcon :name="open ? 'chevron-down' : 'chevron-right'" :size="16" />
      <span class="ui-repeater__words">
        <span ref="lineEl" class="ui-repeater__line">
          <span v-if="heading" class="ui-repeater__position">{{ position }}</span>
          <span ref="titleEl" class="ui-repeater__title">{{ title }}</span>
          {{ ' ' }}
          <span v-if="summary" ref="summaryEl" class="ui-repeater__summary">{{ summary }}</span>
        </span>
        <span v-if="note && !invalid" class="ui-repeater__marker ui-repeater__marker--note">
          <UiIcon :name="noticeIcon.warning" :size="14" /><span class="ui-repeater__note">{{ note }}</span>
        </span>
      </span>
      <span v-if="invalid" class="ui-repeater__marker ui-repeater__marker--error">
        <UiIcon :name="noticeIcon.error" :size="14" /><span class="ui-repeater__marker-text">{{ t('field.repeater.row_error') }}</span>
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
      min-block-size: var(--k-h-row);
      padding: var(--k-space-2) var(--k-space-4);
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

      @include mixins.focus-ring;

      > .ui-icon { flex: none; }

      @include mixins.hover {
        background: var(--k-bg-subtle);
      }
    }

    &__words {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-inline-size: 0;
    }

    &__line {
      display: flex;
      min-inline-size: 0;
      white-space: nowrap;
    }

    &__title,
    &__summary {
      flex: 0 1 auto;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    &__summary {
      flex: 1 1 0;
      margin-inline-start: var(--k-space-8);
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
    }

    &__marker--note {
      align-items: flex-start;
      gap: var(--k-space-4);
      color: var(--k-text-muted);
      font-size: var(--k-text-sm);
      font-weight: var(--k-weight-regular);
      line-height: var(--k-leading-sm);

      > .ui-icon { flex: none; color: var(--k-warning-icon); }
    }

    &__note {
      overflow-wrap: anywhere;
      white-space: normal;
    }

    &__position,
    &__marker-text {
      @include mixins.sr-only;
    }

    &__toggle--narrow {
      .ui-repeater__line {
        display: -webkit-box;
        overflow: hidden;
        overflow-wrap: anywhere;
        white-space: normal;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
      }

      .ui-repeater__title,
      .ui-repeater__summary {
        overflow: visible;
      }
    }
  }
}
</style>
