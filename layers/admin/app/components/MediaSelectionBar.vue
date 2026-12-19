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
          <KestrelUiButton size="sm" variant="ghost" aria-keyshortcuts="Control+A Meta+A" @click="emit('selectAll')">{{ t('media.selection.selectAllOnPage', { n: pageCount }) }}</KestrelUiButton>
          <template #content><KestrelUiKbd>{{ t('media.selection.keySelectAll') }}</KestrelUiKbd></template>
        </KestrelUiTooltip>
      </template>
      <KestrelUiButton v-if="canDetails" size="sm" variant="ghost" icon="info" data-test="media-selection-details" @click="emit('details')">{{ t('mediaDetail.open') }}</KestrelUiButton>
      <KestrelUiTooltip v-if="canDelete">
        <KestrelUiButton size="sm" variant="danger-ghost" icon="trash" :disabled="busy" aria-keyshortcuts="Delete Backspace" @click="emit('delete')">{{ trash ? t('media.selection.trash') : t('media.selection.delete') }}</KestrelUiButton>
        <template #content><KestrelUiKbd>{{ t('media.selection.keyDelete') }}</KestrelUiKbd></template>
      </KestrelUiTooltip>
    </KestrelUiBulkBar>
  </div>
</template>

<style lang="scss" scoped>
.media-selection-bar {
  display: flex;
  align-items: center;
  min-height: 2.5rem;
}
</style>
