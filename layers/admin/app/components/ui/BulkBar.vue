<script setup lang="ts">
defineProps<{
  label: string
  clearLabel: string
  clearShortcut?: { keys: string; label: string }
  busy?: boolean
}>()
const emit = defineEmits<{ clear: [] }>()
</script>

<template>
  <div class="ui-bulkbar" role="toolbar" :aria-label="label" :aria-busy="busy || undefined">
    <p class="ui-bulkbar__count">{{ label }}</p>
    <slot name="extra" />
    <slot />
    <KestrelUiTooltip v-if="clearShortcut">
      <KestrelUiButton type="button" size="sm" variant="ghost" icon="x" class="ui-bulkbar__clear" :aria-label="clearLabel" :aria-keyshortcuts="clearShortcut.keys" @click="emit('clear')" />
      <template #content>{{ clearLabel }} <KestrelUiKbd>{{ clearShortcut.label }}</KestrelUiKbd></template>
    </KestrelUiTooltip>
    <KestrelUiButton v-else type="button" size="sm" variant="ghost" icon="x" class="ui-bulkbar__clear" :aria-label="clearLabel" @click="emit('clear')" />
  </div>
</template>

<style lang="scss" scoped>
.ui-bulkbar {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--k-space-4);
  padding: var(--k-space-4) var(--k-space-6);
  border: 1px solid var(--k-border);
  border-radius: var(--k-radius-md);
  background: var(--k-bg-surface);
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;

  &__count {
    margin: 0;
    padding-inline-end: var(--k-space-6);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-medium);
    white-space: nowrap;
  }

  &__clear { min-height: 1.5rem; }
}
</style>
