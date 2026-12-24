<script setup lang="ts">
import { computed, inject, provide, reactive, useId } from 'vue'
import RepeaterRowActions from './RepeaterRowActions.vue'
import RepeaterRowToggle from './RepeaterRowToggle.vue'
import UiSortRow from '../ui/SortRow.vue'
import { heldRowKey } from '../../utils/editor-form-context'
import { REVEAL_EVENT } from '../../utils/reveal'
import { rowPathKey } from '../../utils/row-memory'
import type { RowPart } from '../../utils/row-title'
import { useRowPartText } from '../../composables/useRowPartText'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  path: string
  index: number
  total: number
  position: number
  lead: RowPart | null
  summary: RowPart | null
  fileNames: ReadonlyMap<string, string>
  locale: string
  open: boolean
  hintId: string
  error?: boolean
  problem?: string
  gapText?: string
  note?: string
  disabled?: boolean
  duplicateBlocked?: boolean
  readonly?: boolean
  lifted?: boolean
  dragging?: boolean
  dropBefore?: boolean
  dropAfter?: boolean
}>()

const emit = defineEmits<{
  toggle: []
  reveal: []
  move: [dir: -1 | 1]
  end: [dir: -1 | 1]
  duplicate: []
  remove: []
  gripKeydown: [event: KeyboardEvent]
  gripBlur: [event: FocusEvent]
  pointerdown: [event: PointerEvent]
  pointermove: [event: PointerEvent]
  pointerup: [event: PointerEvent]
  pointercancel: [event: PointerEvent]
}>()

const { t } = useT()
const bodyId = useId()
const noteId = useId()
provide(rowPathKey, props.path)

const heading = useRowPartText(() => props.lead, () => props.locale, () => props.fileNames)
const summaryText = useRowPartText(() => props.summary, () => props.locale, () => props.fileNames)
const name = computed(() => (heading.value
  ? t('field.repeater.row_name', { n: props.index + 1, title: heading.value })
  : t('field.repeater.item_label', { n: props.index + 1 })))
const named = computed(() => ({ n: props.index + 1, row: name.value }))

const outer = inject(heldRowKey, null)
const held = reactive(new Set<symbol>())
provide(heldRowKey, (token, holds) => {
  if (holds) held.add(token)
  else held.delete(token)
  outer?.(token, holds)
})
const invalid = computed(() => props.error || held.size > 0)
const marked = computed(() => invalid.value || !!props.gapText)
const closedNote = computed(() => (props.open || invalid.value ? undefined : props.note))
const actions = computed(() => ({ name: name.value, n: props.index + 1, disabled: props.disabled, duplicateBlocked: props.duplicateBlocked }))
</script>

<template>
  <UiSortRow
    as="div"
    class="ui-repeater__row"
    :class="{ 'is-open': open, 'is-invalid': invalid && !open, 'ui-repeater__row--readonly': readonly, 'ui-repeater__row--marked': marked }"
    role="group"
    :aria-label="name"
    :data-row-invalid="invalid || undefined"
    :data-row-title="heading || undefined"
    v-on="{ [REVEAL_EVENT]: () => emit('reveal') }"
    :label="name"
    :index="position"
    :total="total"
    :hint-id="hintId"
    :disabled="disabled"
    :reorderable="!readonly"
    :lifted="lifted"
    :dragging="dragging"
    :drop-before="dropBefore"
    :drop-after="dropAfter"
    :up-label="t('field.repeater.move_up', named)"
    :down-label="t('field.repeater.move_down', named)"
    @grip-keydown="emit('gripKeydown', $event)"
    @grip-blur="emit('gripBlur', $event)"
    @pointerdown="emit('pointerdown', $event)"
    @pointermove="emit('pointermove', $event)"
    @pointerup="emit('pointerup', $event)"
    @pointercancel="emit('pointercancel', $event)"
    @move="(dir) => emit('move', dir)"
    @end="(dir) => emit('end', dir)"
  >
    <template #heading>
      <RepeaterRowToggle
        :index="index"
        :heading="heading"
        :summary="summaryText"
        :describedby="closedNote ? noteId : undefined"
        :open="open"
        :controls="bodyId"
        :invalid="invalid"
        :problem="problem"
        :gap-text="gapText"
        @toggle="emit('toggle')"
      />
    </template>
    <template v-if="!readonly && invalid" #actions>
      <span class="ui-sort-row__narrow"><RepeaterRowActions v-bind="actions" remove-only @remove="emit('remove')" /></span>
    </template>
    <template v-if="!readonly" #trailing>
      <RepeaterRowActions v-bind="actions" @duplicate="emit('duplicate')" @remove="emit('remove')" />
    </template>
    <template v-if="!readonly" #menu>
      <RepeaterRowActions v-bind="actions" menu :remove-beside="invalid" :total="marked ? total : undefined" @move="(dir) => emit('move', dir)" @duplicate="emit('duplicate')" @remove="emit('remove')" />
    </template>
    <template #body>
      <KestrelUiNoteLine v-if="closedNote" :id="noteId" tone="warning" size="sm" class="ui-repeater__marker--note"><span class="ui-repeater__note">{{ closedNote }}</span></KestrelUiNoteLine>
      <div v-show="open" :id="bodyId" class="ui-repeater__body">
        <slot />
      </div>
    </template>
  </UiSortRow>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-repeater {
    &__row {
      min-inline-size: 0;

      &.ui-sort-row { border-color: var(--k-border); }
      &.ui-sort-row.is-open { border-color: var(--k-border-strong); }
      &.ui-sort-row.is-dragging { border-color: var(--k-accent); }
      &.ui-sort-row.is-invalid { @include mixins.invalid-frame; }
    }

    &__row.is-open > .ui-sort-row__head > .ui-repeater__toggle {
      font-weight: var(--k-weight-semibold);
    }

    @include mixins.sort-list-narrow {
      &__row--marked > .ui-sort-row__head > :is([data-sort='up'], [data-sort='down']) {
        display: none;
      }
    }

    &__marker--note {
      padding: 0 var(--k-space-8) var(--k-space-6);
    }

    &__body {
      padding: var(--k-space-8);
      border-block-start: var(--k-line) solid var(--k-border);
    }
  }
}
</style>
