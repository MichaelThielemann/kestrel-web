<script setup lang="ts">
import { countMessage } from '../../utils/count-message'
import { computed, onMounted, onUnmounted, ref, useId, useSlots, watch } from 'vue'
import { BULK_MORE, useBulkBarFit, type BulkMenu } from '#kestrel-admin/composables/useBulkBarFit'
import { useHoldLayout } from '#kestrel-admin/composables/useLayoutHold'
import { useT } from '#kestrel-admin/composables/useT'
import type { BulkAction } from '#kestrel-admin/utils/bulk-actions'

const props = defineProps<{
  count?: number
  label?: string
  clearLabel?: string
  clearShortcut?: { keys: string; label: string }
  busy?: boolean
  actions?: readonly BulkAction[]
}>()
const emit = defineEmits<{ clear: [] }>()
const slots = useSlots()
useHoldLayout()

const { t } = useT()
const text = computed(() => props.label ?? countMessage(t, 'selection.count', props.count ?? 0))
const clearText = computed(() => props.clearLabel ?? t('list.clearSelection'))

const bar = ref<HTMLElement | null>(null)
const noteId = useId()
let resizes: ResizeObserver | null = null

const { form, folded, inMenu, menuAt, menu, menuUsed, cut, fit, onMenuCloseFocus, runListed } = useBulkBarFit(
  bar,
  () => props.actions ?? [],
)
const menuItems = computed(() =>
  inMenu.value.map((action) => ({
    label: action.label,
    value: action.key,
    danger: action.danger,
    disabled: props.busy || action.disabled || action.loading,
  })),
)

function chooseFromMenu(key: string) {
  const action = props.actions?.find((candidate) => candidate.key === key)
  if (action) runListed(action)
}

const beside = computed(() => (props.actions ?? []).filter((action) => action.beside === true))
const inRow = computed(() => (props.actions ?? []).filter((action) => action.beside !== true))
const drawn = (action: BulkAction) => ({
  action,
  side: form.value.stacked && !slots.note ? ('bottom' as const) : ('top' as const),
  busy: props.busy,
  short: form.value.short,
  bare: form.value.bare,
  cut: cut.value.has(action.key),
})

const head = ref<HTMLElement | null>(null)
const heldWidth = ref<number>()
function runBeside(action: BulkAction, event: MouseEvent) {
  if (event.detail > 0) heldWidth.value = head.value?.offsetWidth
  runListed(action)
}

function dropRepeatedEnter(event: KeyboardEvent) {
  if (event.key !== 'Enter' || !event.repeat) return
  event.preventDefault()
  event.stopPropagation()
}

function setMenu(instance: unknown) {
  menu.value = isBulkMenu(instance) ? instance : null
}

function isBulkMenu(value: unknown): value is BulkMenu {
  return typeof value === 'object' && value !== null && 'isOpen' in value && 'close' in value
}

watch(
  () => [text.value, ...(props.actions ?? []).map((action) => action.progress ?? action.label)].join('\n'),
  () => void fit(),
  { flush: 'post' },
)

function scrollerOf(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (parent.scrollHeight > parent.clientHeight && /auto|scroll/.test(getComputedStyle(parent).overflowY))
      return parent
  }
  return null
}

function keepTickedRowInView() {
  const box = document.activeElement
  if (!(box instanceof HTMLElement) || !bar.value || !box.matches('input[type="checkbox"], [role="checkbox"]')) return
  const row = box.closest<HTMLElement>('tr, li') ?? box
  row.scrollIntoView?.({ block: 'nearest' })
  const covered = row.getBoundingClientRect().bottom - bar.value.getBoundingClientRect().top
  if (covered > 0) scrollerOf(row)?.scrollBy?.({ top: covered })
}

onMounted(async () => {
  await fit()
  keepTickedRowInView()
  if (typeof ResizeObserver === 'undefined' || !bar.value) return
  let room = bar.value.parentElement?.clientWidth
  resizes = new ResizeObserver(() => {
    const next = bar.value?.parentElement?.clientWidth
    if (next !== room) {
      room = next
      heldWidth.value = undefined
      void fit()
    }
    keepTickedRowInView()
  })
  resizes.observe(bar.value)
  if (bar.value.parentElement) resizes.observe(bar.value.parentElement)
})

onUnmounted(() => {
  resizes?.disconnect()
  resizes = null
})
</script>

<template>
  <div
    ref="bar"
    class="ui-bulkbar"
    role="toolbar"
    :aria-label="text"
    :aria-describedby="$slots.note ? noteId : undefined"
    :aria-busy="busy || undefined"
    :data-stacked="form.stacked || undefined"
    :data-fold="actions?.length ? '' : undefined"
    :data-bare="form.bare || undefined"
    :data-tight="form.tight || undefined"
    :data-short="form.short || undefined"
    data-toast-clear
    @pointerleave="heldWidth = undefined"
    @keydown.capture="dropRepeatedEnter"
  >
    <div
      ref="head"
      class="ui-bulkbar__head"
      :style="{ minInlineSize: heldWidth === undefined || form.stacked ? undefined : `${heldWidth}px` }"
    >
      <KestrelUiSelectionCount class="ui-bulkbar__count">{{ text }}</KestrelUiSelectionCount>
      <KestrelUiBulkBarAction
        v-for="action in beside"
        :key="action.key"
        v-bind="drawn(action)"
        @run="runBeside(action, $event)"
      />
    </div>
    <div class="ui-bulkbar__actions">
      <slot name="extra" />
      <template v-for="(action, index) in inRow" :key="action.key">
        <KestrelUiActionMenu
          v-if="menuUsed && action.key === menuAt"
          :ref="setMenu"
          :items="menuItems"
          :label="t('editor.moreActions')"
          @select="chooseFromMenu"
          @close-auto-focus="onMenuCloseFocus"
        >
          <template #trigger>
            <KestrelUiButton
              type="button"
              size="sm"
              variant="secondary"
              icon="more-horizontal"
              class="ui-bulkbar__more"
              :class="{ 'ui-bulkbar__away': !form.folded }"
              :data-bulk-key="BULK_MORE"
              :aria-label="t('editor.moreActions')"
              :disabled="busy"
            />
          </template>
        </KestrelUiActionMenu>
        <KestrelUiBulkBarAction
          v-bind="drawn(action)"
          :class="{ 'ui-bulkbar__away': folded.has(action.key), 'ui-bulkbar__first': index === 0 }"
          @run="runListed(action)"
        />
      </template>
      <slot />
    </div>
    <KestrelUiTooltip v-if="clearShortcut">
      <KestrelUiButton
        type="button"
        size="sm"
        variant="ghost"
        icon="x"
        class="ui-bulkbar__clear"
        :aria-label="clearText"
        :aria-keyshortcuts="clearShortcut.keys"
        @click="emit('clear')"
      />
      <template #content><KestrelUiKeyTip :label="clearText" :shortcut="clearShortcut.label" /></template>
    </KestrelUiTooltip>
    <KestrelUiButton
      v-else
      type="button"
      size="sm"
      variant="ghost"
      icon="x"
      class="ui-bulkbar__clear"
      :aria-label="clearText"
      @click="emit('clear')"
    />
    <div v-if="$slots.note" :id="noteId" class="ui-bulkbar__note"><slot name="note" /></div>
  </div>
</template>

<style lang="scss" scoped>
.ui-bulkbar {
  position: sticky;
  inset-block-end: var(--k-space-8);
  z-index: 2;
  display: grid;
  grid-template-areas: 'head actions clear';
  grid-template-columns: repeat(3, auto);
  flex: 0 0 auto;
  align-items: center;
  align-self: flex-start;
  gap: var(--k-space-8);
  inline-size: fit-content;
  min-width: 0;
  max-width: calc(100% - 2 * var(--k-space-8));
  margin: var(--k-space-8);
  padding: var(--k-space-4) var(--k-space-6);
  border: var(--k-line) solid var(--k-border-strong);
  border-radius: var(--k-radius-md);
  background: var(--k-bg-surface);
  box-shadow: var(--k-shadow-popover);

  &[data-stacked] {
    grid-template-areas:
      'head clear'
      'actions actions';
    grid-template-columns: minmax(0, 1fr) auto;
    row-gap: var(--k-space-4);
  }

  &__head {
    display: flex;
    grid-area: head;
    align-items: center;
    gap: var(--k-space-8);
    min-width: 0;
  }

  &__actions {
    display: flex;
    grid-area: actions;
    align-items: center;
    gap: var(--k-space-8);
    min-width: 0;
  }

  &[data-stacked]:not([data-fold]) &__actions {
    flex-wrap: wrap;
  }

  &:not([data-stacked]) &__count,
  &:not([data-short]) &__head:has(.ui-button) &__count,
  &__head :deep(.ui-button),
  &__actions :deep(.ui-button) {
    white-space: nowrap;
  }

  &,
  & :deep(*:not(.ui-button)) {
    transition-property: none;
  }

  &__head :deep(.ui-button),
  &__actions :deep(.ui-button) {
    flex: 0 0 auto;
  }

  &__actions :deep(.ui-bulkbar__away) {
    display: none;
  }

  &__actions :deep(.ui-bulkbar__over) {
    position: relative;
  }

  &__actions :deep(.ui-bulkbar__over .ui-button__spinner) {
    position: absolute;
    inset: 0;
    margin: auto;
  }

  &__actions :deep(.ui-bulkbar__over .ui-button__label) {
    opacity: 0;
  }

  &[data-short] &__head :deep(.ui-button__icon),
  &[data-bare] &__actions :deep(.ui-button:not(.ui-bulkbar__more) .ui-button__icon) {
    display: none;
  }

  &[data-tight] &__actions :deep(.ui-bulkbar__first) {
    flex: 0 1 auto;
    min-inline-size: 5rem;
  }

  &[data-tight] &__actions :deep(.ui-button__label) {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  :deep(.ui-bulkbar__clear) {
    grid-area: clear;
    justify-self: end;
  }

  &__note {
    grid-column: 1 / -1;
    inline-size: 0;
    min-inline-size: 100%;
  }

  &__count {
    margin: 0;

    &:last-child,
    .ui-bulkbar:not([data-stacked]) & {
      padding-inline-end: var(--k-space-6);
    }
  }
}
</style>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} .ui-table-scroll:has(~ .ui-bulkbar) {
  min-block-size: 6rem;
}
</style>
