<script setup lang="ts">
import { computed } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ label: string; pageCount: number; allSelected: boolean; canDelete: boolean; trash?: boolean; busy?: boolean; canDetails?: boolean }>()
const emit = defineEmits<{ selectAll: []; clear: []; delete: []; details: [] }>()
const { t } = useT()

const clearShortcut = computed(() => ({ keys: 'Escape', label: t('media.selection.keyEscape') }))
</script>

<template>
  <div class="media-selection-bar">
    <KestrelUiBulkBar :label="label" :clear-label="t('media.selection.clear')" :clear-shortcut="clearShortcut" :busy="busy" @clear="emit('clear')">
      <template #extra>
        <KestrelUiTooltip v-if="!allSelected">
          <KestrelUiButton size="sm" variant="ghost" wrap class="media-selection-bar__all" aria-keyshortcuts="Control+A Meta+A" @click="emit('selectAll')">{{ t('media.selection.selectAllOnPage', { n: pageCount }) }}</KestrelUiButton>
          <template #content><KestrelUiKbd>{{ t('media.selection.keySelectAll') }}</KestrelUiKbd></template>
        </KestrelUiTooltip>
      </template>
      <KestrelUiButton v-if="canDetails" size="sm" variant="ghost" icon="info" data-test="media-selection-details" @click="emit('details')"><span class="ui-button__hideable media-selection-bar__label">{{ t('mediaDetail.open') }}</span></KestrelUiButton>
      <KestrelUiTooltip v-if="canDelete">
        <KestrelUiButton size="sm" variant="danger-ghost" icon="trash" :disabled="busy" aria-keyshortcuts="Delete Backspace" @click="emit('delete')"><span class="ui-button__hideable media-selection-bar__label">{{ trash ? t('media.selection.trash') : t('media.selection.delete') }}</span></KestrelUiButton>
        <template #content><KestrelUiKbd>{{ t('media.selection.keyDelete') }}</KestrelUiKbd></template>
      </KestrelUiTooltip>
    </KestrelUiBulkBar>
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-selection-bar {
  display: flex;
  align-items: center;
  min-height: var(--k-h-control);

  :deep(.ui-bulkbar) {
    row-gap: var(--k-space-4);
    padding: 0;
    border: 0;
    background: transparent;
  }
}

@media (max-width: 40rem) {
  .media-selection-bar__label { @include mixins.sr-only; }

  .media-selection-bar :deep(.ui-bulkbar) {
    display: flex;
    flex: 1 1 auto;
    column-gap: var(--k-space-2);
    row-gap: var(--k-space-2);

    .ui-bulkbar__count { flex-basis: 100%; }
  }

  .media-selection-bar :deep(.media-selection-bar__all) {
    flex: 1 1 0;
    min-inline-size: 0;
    padding-block: 0;
    padding-inline: var(--k-space-4);
  }
}
</style>
