<script setup lang="ts">
import { computed } from 'vue'
import type { SelectionScope } from '#kestrel-admin/composables/useSelectAll'
import { useSelectionBar, type ChosenAction } from '#kestrel-admin/composables/useSelectionBar'
import { selectFilesLabel } from '../composables/useMediaSelectAll'
import type { BulkAction } from '../utils/bulk-actions'
import type { MediaUsageFilter } from '../utils/media-use'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  label: string
  pageCount: number
  allSelected: boolean
  canMove?: boolean
  canDelete: boolean
  busy?: boolean
  canDetails?: boolean
  files?: number
  scope?: SelectionScope
  usageFilter?: MediaUsageFilter
  trash?: boolean
}>()
const emit = defineEmits<{ selectAll: []; selectPage: []; clear: []; move: []; delete: []; details: [] }>()
const { t } = useT()

const clearShortcut = computed(() => ({ keys: 'Escape', label: t('media.selection.keyEscape') }))
const { reading, selectAll, limited, notesFor } = useSelectionBar({
  area: 'mediaSelection', count: () => props.files ?? 0, scope: () => props.scope, onSelectAll: () => emit('selectAll'),
  selectAll: (n) => selectFilesLabel(t, props.usageFilter ?? 'all', n),
})

const onChosen = computed<ChosenAction[]>(() => [
  ...(props.canDetails
    ? [{ key: 'details', label: t('mediaDetail.open'), icon: 'info' as const, test: 'media-selection-details', run: () => emit('details') }]
    : []),
  ...(props.allSelected
    ? []
    : [{ key: 'select-page', label: t('media.selection.selectAllOnPage', { n: props.pageCount }), short: { label: t('media.selection.selectAllShort'), name: t('media.selection.selectAllShortName', { n: props.pageCount }) }, shortcut: { keys: 'Control+A Meta+A', label: t('media.selection.keySelectAll') }, run: () => emit('selectPage') }]),
  ...(props.canMove ? [{ key: 'move', action: 'move', label: t('media.selection.move'), icon: 'folder-input' as const, run: () => emit('move') }] : []),
  ...(props.canDelete
    ? [{ key: 'delete', ...(props.trash ? {} : { action: 'delete' }), label: t('media.selection.delete'), icon: 'trash' as const, danger: true, shortcut: { keys: 'Delete Backspace', label: t('media.selection.keyDelete') }, run: () => emit('delete') }]
    : []),
])
const actions = computed<BulkAction[]>(() => [...selectAll.value, ...limited(onChosen.value)])
const notes = computed(() => notesFor(onChosen.value))
</script>

<template>
  <KestrelUiBulkBar :label="label" :clear-label="t('media.selection.clear')" :clear-shortcut="clearShortcut" :busy="busy || reading" :actions="actions" data-test="media-selection-bar" @clear="emit('clear')">
    <template v-if="notes.length" #note>
      <KestrelUiNoteLine v-for="note in notes" :key="note.message" tone="info" as="div" size="sm"><KestrelUiMessageLines :text="note" /></KestrelUiNoteLine>
    </template>
  </KestrelUiBulkBar>
</template>
