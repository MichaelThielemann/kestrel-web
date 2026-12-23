<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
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
const text = computed(() => props.label ?? t('list.selected', { n: props.count ?? 0 }))
const clearText = computed(() => props.clearLabel ?? t('list.clearSelection'))

const bar = ref<HTMLElement | null>(null)
let resizes: ResizeObserver | null = null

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

onMounted(() => {
  keepTickedRowInView()
  if (typeof ResizeObserver === 'undefined' || !bar.value) return
  resizes = new ResizeObserver(keepTickedRowInView)
  resizes.observe(bar.value)
})

onUnmounted(() => {
  resizes?.disconnect()
  resizes = null
})
</script>

<template>
  <div ref="bar" class="ui-bulkbar" role="toolbar" :aria-label="text" :aria-busy="busy || undefined" data-toast-clear>
    <p class="ui-bulkbar__count">{{ text }}</p>
    <slot name="extra" />
    <KestrelUiTooltip v-for="action in actions" :key="action.key" :disabled="!action.shortcut">
      <KestrelUiButton type="button" size="sm" :variant="action.danger ? 'danger' : 'secondary'" :icon="action.icon" :disabled="busy || action.disabled" :loading="action.loading" :aria-keyshortcuts="action.shortcut?.keys" :data-test="action.test" @click="action.run()">{{ action.label }}</KestrelUiButton>
      <template #content><KestrelUiKbd>{{ action.shortcut?.label }}</KestrelUiKbd></template>
    </KestrelUiTooltip>
    <slot />
    <KestrelUiTooltip v-if="clearShortcut">
      <KestrelUiButton type="button" size="sm" variant="ghost" icon="x" class="ui-bulkbar__clear" :aria-label="clearText" :aria-keyshortcuts="clearShortcut.keys" @click="emit('clear')" />
      <template #content>{{ clearText }} <KestrelUiKbd>{{ clearShortcut.label }}</KestrelUiKbd></template>
    </KestrelUiTooltip>
    <KestrelUiButton v-else type="button" size="sm" variant="ghost" icon="x" class="ui-bulkbar__clear" :aria-label="clearText" @click="emit('clear')" />
  </div>
</template>

<style lang="scss" scoped>
.ui-bulkbar {
  position: sticky;
  inset-block-end: var(--k-space-8);
  z-index: 2;
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  align-self: flex-start;
  gap: var(--k-space-8);
  inline-size: fit-content;
  min-width: 0;
  max-width: calc(100% - 2 * var(--k-space-8));
  margin: var(--k-space-8);
  padding: var(--k-space-4) var(--k-space-6);
  border: var(--k-line) solid var(--k-border);
  border-radius: var(--k-radius-md);
  background: var(--k-bg-surface);
  box-shadow: var(--k-shadow-popover);

  &__count {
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
