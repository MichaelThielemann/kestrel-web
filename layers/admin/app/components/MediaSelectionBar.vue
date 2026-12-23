<script setup lang="ts">
import { computed } from 'vue'
import type { BulkAction } from '../utils/bulk-actions'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ label: string; pageCount: number; allSelected: boolean; canDelete: boolean; trash?: boolean; busy?: boolean; canDetails?: boolean }>()
const emit = defineEmits<{ selectAll: []; clear: []; delete: []; details: [] }>()
const { t } = useT()

const clearShortcut = computed(() => ({ keys: 'Escape', label: t('media.selection.keyEscape') }))

const actions = computed<BulkAction[]>(() => [
  ...(props.canDetails
    ? [{ key: 'details', label: t('mediaDetail.open'), icon: 'info' as const, test: 'media-selection-details', run: () => emit('details') }]
    : []),
  ...(props.allSelected
    ? []
    : [{ key: 'select-all', label: t('media.selection.selectAllOnPage', { n: props.pageCount }), short: { label: t('media.selection.selectAllShort'), name: t('media.selection.selectAllShortName', { n: props.pageCount }) }, shortcut: { keys: 'Control+A Meta+A', label: t('media.selection.keySelectAll') }, run: () => emit('selectAll') }]),
  ...(props.canDelete
    ? [{ key: 'delete', label: props.trash ? t('media.selection.trash') : t('media.selection.delete'), icon: 'trash' as const, danger: true, shortcut: { keys: 'Delete Backspace', label: t('media.selection.keyDelete') }, run: () => emit('delete') }]
    : []),
])
</script>

<template>
  <KestrelUiBulkBar :label="label" :clear-label="t('media.selection.clear')" :clear-shortcut="clearShortcut" :busy="busy" :actions="actions" data-test="media-selection-bar" @clear="emit('clear')" />
</template>
