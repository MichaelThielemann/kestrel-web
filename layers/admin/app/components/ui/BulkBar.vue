<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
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

const stacked = ref(false)
const folded = ref(0)
const bare = ref(false)
const tight = ref(false)
const menuUsed = ref(false)
const foldable = computed(() => (props.actions ?? []).filter((action, index) => index > 0 && !action.danger))
const inMenu = computed(() => folded.value > 0 ? foldable.value.slice(-folded.value) : [])
const menuKeys = computed(() => new Set(inMenu.value.map((action) => action.key)))
const menuItems = computed(() => inMenu.value.map((action) => ({ label: action.label, value: action.key, disabled: props.busy || action.disabled || action.loading })))
let fitting = 0

function overflows(): boolean {
  return !!bar.value && bar.value.scrollWidth > bar.value.clientWidth
}

async function fit() {
  const run = ++fitting
  async function overflowsWith(next: { stacked: boolean; folded: number; bare?: boolean }) {
    stacked.value = next.stacked
    folded.value = next.folded
    if (next.folded) menuUsed.value = true
    bare.value = next.bare ?? false
    tight.value = false
    await nextTick()
    return run === fitting && overflows()
  }
  if (!await overflowsWith({ stacked: false, folded: 0 })) return
  for (let count = 0; count <= foldable.value.length; count++) {
    if (!await overflowsWith({ stacked: true, folded: count })) return
  }
  if (await overflowsWith({ stacked: true, folded: foldable.value.length, bare: true })) tight.value = true
}

function chooseFromMenu(key: string) {
  props.actions?.find((action) => action.key === key)?.run()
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
    :data-stacked="stacked || undefined"
    :data-fold="actions?.length ? '' : undefined"
    :data-bare="bare || undefined"
    :data-tight="tight || undefined"
    data-toast-clear
  >
    <p class="ui-bulkbar__count">{{ text }}</p>
    <div class="ui-bulkbar__actions">
      <slot name="extra" />
      <template v-for="(action, index) in actions" :key="action.key">
        <KestrelUiActionMenu v-if="menuUsed && action.key === foldable.at(-1)?.key" :items="menuItems" :label="t('editor.moreActions')" @select="chooseFromMenu">
          <template #trigger>
            <KestrelUiButton type="button" size="sm" variant="secondary" icon="more-horizontal" class="ui-bulkbar__more" :class="{ 'ui-bulkbar__away': !folded }" :aria-label="t('editor.moreActions')" :disabled="busy" />
          </template>
        </KestrelUiActionMenu>
        <KestrelUiTooltip :disabled="!action.shortcut">
          <KestrelUiButton type="button" size="sm" :variant="action.danger ? 'danger' : 'secondary'" :icon="action.icon" :class="{ 'ui-bulkbar__away': menuKeys.has(action.key), 'ui-bulkbar__first': index === 0 }" :title="tight && index === 0 ? action.label : undefined" :disabled="busy || action.disabled" :loading="action.loading" :aria-keyshortcuts="action.shortcut?.keys" :data-test="action.test" @click="action.run()">{{ action.label }}</KestrelUiButton>
          <template #content><KestrelUiKbd>{{ action.shortcut?.label }}</KestrelUiKbd></template>
        </KestrelUiTooltip>
      </template>
      <slot />
    </div>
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

  &__actions :deep(.ui-bulkbar__away) {
    display: none;
  }

  &[data-bare] &__actions :deep(.ui-button:not(.ui-bulkbar__more) .ui-button__icon) {
    display: none;
  }

  &[data-tight] &__actions :deep(.ui-bulkbar__first) {
    flex: 0 1 auto;
    min-width: 0;
  }

  &[data-tight] &__actions :deep(.ui-bulkbar__first .ui-button__label) {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  :deep(.ui-bulkbar__clear) {
    grid-area: clear;
    justify-self: end;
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
