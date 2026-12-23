<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'
import UiSortRow from './SortRow.vue'
import { reorder } from '../../utils/reorder'
import { useBlockPointerDrag } from '#kestrel-admin/composables/useBlockPointerDrag'
import { useT } from '#kestrel-admin/composables/useT'

/** One entry of a sortable list: a stable key and the name the controls and announcements use. */
export interface SortListItem {
  key: string
  label: string
}

const props = withDefaults(defineProps<{
  items: readonly SortListItem[]
  label: string
  disabled?: boolean
  removable?: boolean
  reorderable?: boolean
  numbered?: boolean
  warnings?: readonly string[]
  warningLabels?: Readonly<Record<string, string>>
  describedBy?: string
  invalid?: boolean
}>(), { disabled: false, removable: false, reorderable: true, numbered: false, warnings: () => [], warningLabels: () => ({}), describedBy: undefined, invalid: false })

const emit = defineEmits<{
  move: [from: number, to: number]
  remove: [key: string]
  empty: []
}>()

const { t } = useT()
const hintId = `${useId()}-sort-hint`
const listRef = ref<HTMLElement | null>(null)
const rootRef = ref<HTMLElement | null>(null)
const FOCUSABLE = 'button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

function focusAfterList() {
  const root = rootRef.value
  if (!root) return
  const after = [...(root.parentElement?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
    .find((el) => !root.contains(el) && (root.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
  const target = after ?? root
  target.focus()
}
const live = ref('')

const lifted = ref<{ key: string; from: number; order: string[] } | null>(null)
const shown = computed<SortListItem[]>(() => {
  const state = lifted.value
  if (!state) return [...props.items]
  const byKey = new Map(props.items.map((item) => [item.key, item]))
  return state.order.map((key) => byKey.get(key)).filter((item): item is SortListItem => item !== undefined)
})

function announce(text: string) {
  live.value = ''
  void nextTick(() => { live.value = text })
}

const say = (key: string, label: string, pos: number) => {
  announce(t(key, { label, pos: pos + 1, total: props.items.length }))
}

function focusIn(key: string, control: string) {
  void nextTick(() => {
    const row = [...(listRef.value?.children ?? [])].find((el) => el instanceof HTMLElement && el.dataset.key === key)
    const target = row?.querySelector<HTMLElement>(`[data-sort="${control}"]`)
    target?.focus()
  })
}

function commit(from: number, to: number) {
  const item = props.items[from]
  if (!item || from === to) return
  emit('move', from, to)
  say('sortList.moved', item.label, to)
}

function onMove(index: number, dir: -1 | 1) {
  const item = props.items[index]
  if (!item) return
  commit(index, index + dir)
  focusIn(item.key, dir === -1 ? 'up' : 'down')
}

function onRemove(key: string) {
  const index = props.items.findIndex((item) => item.key === key)
  const label = props.items[index]?.label ?? key
  emit('remove', key)
  announce(t('sortList.removed', { label }))
  void nextTick(() => {
    const next = props.items[Math.min(index, props.items.length - 1)]
    const row = next && [...(listRef.value?.children ?? [])].find((el) => el instanceof HTMLElement && el.dataset.key === next.key)
    const safe = row?.querySelector<HTMLElement>('[data-sort="grip"], [data-sort="up"]')
    if (safe) safe.focus()
    else {
      if (!next) emit('empty')
      focusAfterList()
    }
  })
}

function cancelLift() {
  const state = lifted.value
  if (!state) return
  lifted.value = null
  const item = props.items[state.from]
  if (item) say('sortList.cancelled', item.label, state.from)
}

function onGripKeydown(item: SortListItem, event: KeyboardEvent) {
  if (props.disabled || props.items.length < 2) return
  const state = lifted.value
  if (event.key === ' ' || event.key === 'Spacebar') {
    event.preventDefault()
    if (!state) {
      const from = props.items.findIndex((entry) => entry.key === item.key)
      lifted.value = { key: item.key, from, order: props.items.map((entry) => entry.key) }
      say('sortList.lifted', item.label, from)
      return
    }
    const to = state.order.indexOf(state.key)
    lifted.value = null
    if (to !== state.from) emit('move', state.from, to)
    say('sortList.dropped', item.label, to)
    focusIn(item.key, 'grip')
    return
  }
  if (!state) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    cancelLift()
    focusIn(item.key, 'grip')
    return
  }
  const dir = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
  if (!dir) return
  event.preventDefault()
  const at = state.order.indexOf(state.key)
  const to = at + dir
  if (to < 0 || to >= state.order.length) return
  state.order = reorder(state.order, at, to)
  say('sortList.moved', item.label, to)
  focusIn(item.key, 'grip')
}

function onGripBlur(event: FocusEvent) {
  if (lifted.value && event.relatedTarget instanceof Element) cancelLift()
}

const { listEl, dragIndex, dropGap, dragOffset, onHandleDown, onHandleMove, onHandleUp, onHandleCancel } = useBlockPointerDrag({
  disabled: () => props.disabled || lifted.value !== null,
  count: () => props.items.length,
  commit,
})

const setList = (el: unknown) => {
  const node = el instanceof HTMLElement ? el : null
  listRef.value = node
  listEl.value = node
}

const showsGap = (gap: number) => dragIndex.value !== null && dropGap.value === gap && gap !== dragIndex.value && gap !== dragIndex.value + 1
</script>

<template>
  <div ref="rootRef" class="ui-sort-list" tabindex="-1">
    <ul v-show="shown.length" :ref="setList" class="ui-sort-list__rows" role="list" :aria-label="label" :aria-describedby="describedBy" :aria-invalid="invalid ? 'true' : undefined">
      <UiSortRow
        v-for="(item, i) in shown"
        :key="item.key"
        :data-key="item.key"
        :label="item.label"
        :index="i"
        :total="shown.length"
        :hint-id="hintId"
        :disabled="disabled"
        :removable="removable"
        :reorderable="reorderable"
        :numbered="numbered"
        :lifted="lifted?.key === item.key"
        :dragging="dragIndex === i"
        :drop-before="showsGap(i)"
        :drop-after="i === shown.length - 1 && showsGap(shown.length)"
        :warning="warnings.includes(item.key)"
        :warning-label="warningLabels[item.key]"
        :style="dragIndex === i ? { transform: `translateY(${dragOffset}px)` } : undefined"
        @grip-keydown="onGripKeydown(item, $event)"
        @grip-blur="onGripBlur"
        @pointerdown="onHandleDown(i, $event)"
        @pointermove="onHandleMove"
        @pointerup="onHandleUp"
        @pointercancel="onHandleCancel"
        @move="(dir) => onMove(i, dir)"
        @remove="onRemove(item.key)"
      >
        <template v-if="$slots.lead" #lead><slot name="lead" :item="item" :index="i" /></template>
        <template v-if="$slots.label" #label><slot name="label" :item="item" :index="i" /></template>
        <template #meta><slot name="meta" :item="item" :index="i" /></template>
        <template #actions><slot name="actions" :item="item" :index="i" /></template>
      </UiSortRow>
    </ul>
    <p v-if="reorderable && shown.length" :id="hintId" class="ui-sort-list__vh">{{ t('sortList.keyHint') }}</p>
    <p class="ui-sort-list__vh" role="status" aria-live="polite">{{ live }}</p>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-sort-list {
    position: relative;
    min-width: 0;
    container: sort-list / inline-size;
  }

  .ui-sort-list__rows {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .ui-sort-list__vh {
    @include mixins.sr-only;
  }
}
</style>
