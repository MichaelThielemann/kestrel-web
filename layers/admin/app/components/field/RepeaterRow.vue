<script setup lang="ts">
import { computed, inject, provide, reactive, useId } from 'vue'
import UiButton from '../ui/Button.vue'
import UiIcon from '../ui/Icon.vue'
import RepeaterRowActions from './RepeaterRowActions.vue'
import { heldRowKey } from '../../utils/editor-form-context'
import { noticeIcon } from '../../utils/notice-icon'
import { REVEAL_EVENT } from '../../utils/reveal'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  index: number
  total: number
  heading: string
  open: boolean
  error?: boolean
  note?: boolean
  disabled?: boolean
  duplicateBlocked?: boolean
  readonly?: boolean
}>()

const emit = defineEmits<{
  toggle: []
  reveal: []
  dragstart: [event: DragEvent]
  move: [dir: -1 | 1]
  duplicate: []
  remove: []
}>()

const { t } = useT()
const bodyId = useId()

const outer = inject(heldRowKey, null)
const held = reactive(new Set<symbol>())
provide(heldRowKey, (token, holds) => {
  if (holds) held.add(token)
  else held.delete(token)
  outer?.(token, holds)
})
const invalid = computed(() => props.error || held.size > 0)
</script>

<template>
  <div
    class="ui-repeater__row"
    :class="{ 'is-open': open, 'is-invalid': invalid && !open, 'ui-repeater__row--readonly': readonly }"
    role="group"
    :aria-label="t('field.repeater.item_label', { n: index + 1 })"
    :data-row-invalid="invalid || undefined"
    v-on="{ [REVEAL_EVENT]: () => emit('reveal') }"
  >
    <div class="ui-repeater__head">
      <span
        v-if="!readonly"
        class="ui-repeater__gutter"
        :draggable="!disabled"
        aria-hidden="true"
        @dragstart="emit('dragstart', $event)"
      >
        <UiIcon name="grip" :size="16" />
      </span>
      <UiButton variant="bare" class="ui-repeater__toggle" :aria-expanded="open" :aria-controls="bodyId" @click="emit('toggle')">
        <UiIcon :name="open ? 'chevron-down' : 'chevron-right'" :size="16" />
        <span class="ui-repeater__title">{{ heading }}</span>
        <span v-if="invalid" class="ui-repeater__marker ui-repeater__marker--error">
          <UiIcon :name="noticeIcon.error" :size="14" /><span class="ui-repeater__marker-text">{{ t('field.repeater.row_error') }}</span>
        </span>
        <span v-else-if="note" class="ui-repeater__marker ui-repeater__marker--note">
          <UiIcon :name="noticeIcon.warning" :size="14" /><span class="ui-repeater__marker-text">{{ t('field.repeater.row_note') }}</span>
        </span>
      </UiButton>
      <RepeaterRowActions
        v-if="!readonly"
        :index="index"
        :total="total"
        :disabled="disabled"
        :duplicate-blocked="duplicateBlocked"
        @move="(dir) => emit('move', dir)"
        @duplicate="emit('duplicate')"
        @remove="emit('remove')"
      />
    </div>
    <div v-show="open" :id="bodyId" class="ui-repeater__body">
      <slot />
    </div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-repeater {
    &__row {
      min-inline-size: 0;
      border: var(--k-line) solid var(--k-border);
      border-radius: var(--k-radius-md);
      background: var(--k-bg-surface);

      &.is-open { border-color: var(--k-border-strong); }
      &.is-invalid { @include mixins.invalid-frame; }
    }

    &__row-wrap--over .ui-repeater__row {
      outline: var(--k-line-strong) solid var(--k-accent);
      outline-offset: calc(-1 * var(--k-line-strong));
    }

    &__head {
      display: flex;
      align-items: center;
      min-block-size: var(--k-h-row-lg);
      padding: var(--k-space-2) var(--k-space-2) var(--k-space-2) 0;
    }

    &__row--readonly > .ui-repeater__head {
      padding-inline-start: var(--k-space-2);
    }

    &__gutter {
      display: flex;
      flex: none;
      align-items: center;
      justify-content: center;
      inline-size: var(--k-h-control-sm);
      block-size: var(--k-h-control-sm);
      cursor: grab;
      color: var(--k-text-muted);
      user-select: none;

      &:active { cursor: grabbing; }
    }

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

    &__row.is-open > .ui-repeater__head > .ui-repeater__toggle {
      font-weight: var(--k-weight-semibold);
    }

    &__title {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &__marker {
      display: flex;
      flex: none;

      &--error { color: var(--k-danger-text); }
      &--note { color: var(--k-warning-icon); }
    }

    &__marker-text {
      @include mixins.sr-only;
    }

    &__body {
      padding: var(--k-space-8);
      border-block-start: var(--k-line) solid var(--k-border);
    }
  }
}
</style>
