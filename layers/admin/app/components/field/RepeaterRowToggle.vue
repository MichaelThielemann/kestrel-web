<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '../ui/Button.vue'
import UiIcon from '../ui/Icon.vue'
import UiTooltip from '../ui/Tooltip.vue'
import PathText from '../PathText.vue'
import { noticeIcon } from '../../utils/notice-icon'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  index: number
  heading: string
  summary: string
  describedby?: string
  open: boolean
  controls: string
  invalid?: boolean
  problem?: string
  gapText?: string
}>()
const emit = defineEmits<{ toggle: [] }>()

const { t } = useT()
const position = computed(() => t('field.repeater.item_label', { n: props.index + 1 }))
const title = computed(() => props.heading || position.value)
const lineEl = ref<HTMLElement | null>(null)
const titleEl = ref<HTMLElement | null>(null)
const summaryEl = ref<HTMLElement | null>(null)
const tipLines = ref<string[]>([])

const isAddress = (text: string) => /^(?:\/|[a-z][a-z\d+.-]*:\/\/)\S*$/i.test(text)

const overflows = (el: HTMLElement | null) => el !== null && el.clientWidth > 1 && el.scrollWidth > el.clientWidth

function measureCut() {
  const line = lineEl.value
  const cutLines = line !== null && line.scrollHeight > line.clientHeight + 1
  tipLines.value = [
    cutLines || overflows(titleEl.value) ? title.value : '',
    cutLines || overflows(summaryEl.value) ? props.summary : '',
    props.invalid ? (props.problem ?? '') : (props.gapText ?? ''),
  ].filter(Boolean)
  return tipLines.value.length > 0
}
</script>

<template>
  <UiTooltip side="bottom" :align="invalid || gapText ? 'end' : 'center'" :when="measureCut">
    <UiButton
      variant="bare"
      class="ui-repeater__toggle"
      :aria-expanded="open"
      :aria-describedby="describedby"
      :aria-controls="controls"
      @click="emit('toggle')"
    >
      <UiIcon :name="open ? 'chevron-down' : 'chevron-right'" :size="16" />
      <span ref="lineEl" class="ui-repeater__line">
        <span v-if="heading" class="ui-repeater__position">{{ position }}</span>
        <span ref="titleEl" class="ui-repeater__title"
          ><PathText v-if="isAddress(title)" :path="title" /><template v-else>{{ title }}</template></span
        >
        {{ ' ' }}
        <span v-if="summary" ref="summaryEl" class="ui-repeater__summary"
          ><PathText v-if="isAddress(summary)" :path="summary" /><template v-else>{{ summary }}</template></span
        >
      </span>
      <span v-if="invalid" class="ui-repeater__marker ui-repeater__marker--error">
        <UiIcon :name="noticeIcon.error" :size="16" /><span class="ui-repeater__marker-text">{{
          problem || t('field.repeater.row_error')
        }}</span>
      </span>
      <span v-else-if="gapText" class="ui-repeater__marker ui-repeater__marker--gap">
        <UiIcon :name="noticeIcon.warning" :size="16" /><span class="ui-repeater__marker-text">{{ gapText }}</span>
      </span>
    </UiButton>
    <template #content
      ><span v-for="line in tipLines" :key="line" class="ui-repeater__tip-line">{{ line }}</span></template
    >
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

      &[aria-expanded='true'] {
        font-weight: var(--k-weight-semibold);
      }

      > .ui-icon {
        flex: none;
      }

      @include mixins.hover {
        background: var(--k-bg-subtle);
      }
    }

    &__line {
      display: flex;
      flex: 1;
      min-inline-size: 0;
      white-space: nowrap;

      .path-text__part {
        display: inline;
      }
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

    &__toggle:has(> .ui-repeater__marker) {
      padding-inline-end: 0;
    }

    &__marker {
      display: flex;
      flex: none;
      justify-content: center;
      inline-size: var(--k-h-control-sm);

      &--error {
        color: var(--k-danger-text);
      }
      &--gap {
        color: var(--k-warning-text);
      }
    }

    &__position,
    &__marker-text {
      @include mixins.sr-only;
    }

    @include mixins.sort-list-narrow {
      &__toggle[aria-expanded='false'] {
        .ui-repeater__line {
          display: -webkit-box;
          overflow: hidden;
          overflow-wrap: anywhere;
          white-space: normal;
          -webkit-box-orient: vertical;
          -webkit-line-clamp: 2;

          .path-text__part {
            display: inline-block;
          }
        }

        .ui-repeater__line:has(.ui-repeater__summary) {
          color: var(--k-text-muted);
          font-weight: var(--k-weight-regular);
        }

        :is(.ui-repeater__title, .ui-repeater__summary) {
          overflow: visible;
        }

        .ui-repeater__title {
          margin-inline-end: var(--k-space-4);
          color: var(--k-text);
          font-weight: var(--k-weight-medium);
        }

        .ui-repeater__summary {
          margin-inline-start: 0;
        }
      }
    }
  }
}
</style>
