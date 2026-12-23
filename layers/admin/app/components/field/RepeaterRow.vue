<script setup lang="ts">
import { computed, inject, provide, reactive, useId } from 'vue'
import UiIcon from '../ui/Icon.vue'
import RepeaterRowActions from './RepeaterRowActions.vue'
import RepeaterRowToggle from './RepeaterRowToggle.vue'
import { heldRowKey } from '../../utils/editor-form-context'
import { REVEAL_EVENT } from '../../utils/reveal'
import type { RowPart } from '../../utils/row-title'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  index: number
  total: number
  heading: string
  summary: RowPart | null
  locale: string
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
  end: [dir: -1 | 1]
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
      <RepeaterRowToggle
        :index="index"
        :heading="heading"
        :summary="summary"
        :locale="locale"
        :open="open"
        :controls="bodyId"
        :invalid="invalid"
        :note="note"
        @toggle="emit('toggle')"
      />
      <RepeaterRowActions
        v-if="!readonly"
        :index="index"
        :total="total"
        :disabled="disabled"
        :duplicate-blocked="duplicateBlocked"
        @move="(dir) => emit('move', dir)"
        @end="(dir) => emit('end', dir)"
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

    &__row.is-open > .ui-repeater__head > .ui-repeater__toggle {
      font-weight: var(--k-weight-semibold);
    }

    &__body {
      padding: var(--k-space-8);
      border-block-start: var(--k-line) solid var(--k-border);
    }
  }
}
</style>
