<script setup lang="ts">
import { countMessage } from '../../utils/count-message'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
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
useHoldLayout()

const { t } = useT()
const text = computed(() => props.label ?? countMessage(t, 'selection.count', props.count ?? 0))
const clearText = computed(() => props.clearLabel ?? t('list.clearSelection'))

const bar = ref<HTMLElement | null>(null)
let resizes: ResizeObserver | null = null

const { form, folded, inMenu, foldable, menu, menuUsed, cut, fit, onMenuCloseFocus, runListed } = useBulkBarFit(bar, () => props.actions ?? [])
const menuItems = computed(() => inMenu.value.map((action) => ({ label: action.label, value: action.key, disabled: props.busy || action.disabled || action.loading })))

function chooseFromMenu(key: string) {
  const action = props.actions?.find((candidate) => candidate.key === key)
  if (action) runListed(action)
}

const shortened = (action: BulkAction) => (form.value.tight ? action.short : undefined)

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

watch(() => [text.value, ...(props.actions ?? []).map((action) => action.label)].join('\n'), () => void fit(), { flush: 'post' })

function scrollerOf(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (parent.scrollHeight > parent.clientHeight && /auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent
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
    :aria-busy="busy || undefined"
    :data-stacked="form.stacked || undefined"
    :data-fold="actions?.length ? '' : undefined"
    :data-bare="form.bare || undefined"
    :data-snug="form.snug || undefined"
    :data-tight="form.tight || undefined"
    :data-squeeze="form.squeeze || undefined"
    data-toast-clear
    @keydown.capture="dropRepeatedEnter"
  >
    <p class="ui-bulkbar__count">{{ text }}</p>
    <div class="ui-bulkbar__actions">
      <slot name="extra" />
      <template v-for="(action, index) in actions" :key="action.key">
        <KestrelUiActionMenu v-if="menuUsed && action.key === foldable.at(-1)?.key" :ref="setMenu" :items="menuItems" :label="t('editor.moreActions')" @select="chooseFromMenu" @close-auto-focus="onMenuCloseFocus">
          <template #trigger>
            <KestrelUiButton type="button" size="sm" variant="secondary" icon="more-horizontal" class="ui-bulkbar__more" :class="{ 'ui-bulkbar__away': !form.folded }" :data-bulk-key="BULK_MORE" :aria-label="t('editor.moreActions')" :disabled="busy" />
          </template>
        </KestrelUiActionMenu>
        <KestrelUiTooltip :side="form.stacked ? 'bottom' : 'top'" :disabled="!action.shortcut && !cut.has(action.key) && !shortened(action)">
          <KestrelUiButton
            type="button"
            size="sm"
            :variant="action.danger ? 'danger' : 'secondary'"
            :icon="action.icon"
            :class="{ 'ui-bulkbar__away': folded.has(action.key), 'ui-bulkbar__first': index === 0, 'ui-bulkbar__danger': action.danger, 'ui-bulkbar__over': action.loading && (!action.icon || form.bare) }"
            :data-bulk-key="action.key"
            :disabled="(busy && !action.loading) || action.disabled"
            :loading="action.loading"
            :aria-keyshortcuts="action.shortcut?.keys"
            :aria-label="shortened(action)?.name"
            :data-test="action.test"
            @click="runListed(action)"
          >{{ shortened(action)?.label ?? action.label }}</KestrelUiButton>
          <template #content><span class="ui-bulkbar__tip"><span v-if="cut.has(action.key) || shortened(action)">{{ action.label }}</span> <KestrelUiKbd v-if="action.shortcut">{{ action.shortcut.label }}</KestrelUiKbd></span></template>
        </KestrelUiTooltip>
      </template>
      <slot />
    </div>
    <KestrelUiTooltip v-if="clearShortcut">
      <KestrelUiButton type="button" size="sm" variant="ghost" icon="x" class="ui-bulkbar__clear" :aria-label="clearText" :aria-keyshortcuts="clearShortcut.keys" @click="emit('clear')" />
      <template #content><span class="ui-bulkbar__tip"><span>{{ clearText }}</span> <KestrelUiKbd>{{ clearShortcut.label }}</KestrelUiKbd></span></template>
    </KestrelUiTooltip>
    <KestrelUiButton v-else type="button" size="sm" variant="ghost" icon="x" class="ui-bulkbar__clear" :aria-label="clearText" @click="emit('clear')" />
  </div>
</template>

<style lang="scss" scoped>
.ui-bulkbar {
  position: sticky;
  inset-block-end: var(--k-space-8);
  z-index: 2;
  display: grid;
  grid-template-areas: 'count actions clear';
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
      'count clear'
      'actions actions';
    grid-template-columns: minmax(0, 1fr) auto;
    row-gap: var(--k-space-4);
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
  &__actions :deep(.ui-button) {
    white-space: nowrap;
  }

  &,
  & :deep(*:not(.ui-button)) {
    transition-property: none;
  }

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

  &[data-bare] &__actions :deep(.ui-button:not(.ui-bulkbar__more) .ui-button__icon) {
    display: none;
  }

  &[data-snug] {
    max-width: calc(100% - 2 * var(--k-space-2));
    margin-inline: var(--k-space-2);
    padding-inline: var(--k-space-2);
  }

  &[data-snug] &__count {
    padding-inline-start: var(--k-space-4);
  }

  &[data-snug] &__actions {
    gap: var(--k-space-4);
  }

  &[data-snug] &__actions :deep(.ui-button) {
    padding-inline: var(--k-space-4);
  }

  &[data-squeeze] &__actions :deep(.ui-bulkbar__danger) {
    flex: 0 1 auto;
    min-inline-size: 0;
  }

  &[data-tight] &__actions :deep(.ui-bulkbar__first) {
    flex: 0 1000 auto;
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

  &__tip {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-6);
  }

  &__count {
    grid-area: count;
    margin: 0;
    padding-inline-end: var(--k-space-6);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-medium);
    min-width: 0;
    overflow-wrap: anywhere;
  }
}
</style>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} .ui-table-scroll:has(~ .ui-bulkbar) {
  min-block-size: 6rem;
}
</style>
