<script setup lang="ts">
import { computed } from 'vue'
import type { SelectionScope } from '#kestrel-admin/composables/useSelectAll'
import { chosenText, useSelectionBar, type ChosenAction } from '#kestrel-admin/composables/useSelectionBar'
import type { BulkAction } from '../utils/bulk-actions'
import type { FailureParts } from '../utils/display-text'
import { stepIcon, type BulkStep } from '../utils/workflow-transitions'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  count: number
  scope?: SelectionScope
  hasWorkflow: boolean
  canUpdate: boolean
  canDelete: boolean
  busy: boolean
  checking?: boolean
  steps?: readonly BulkStep[]
  locked?: FailureParts
}>()
const emit = defineEmits<{ setStatus: [live: boolean]; step: [name: string]; delete: []; clear: []; selectAll: [] }>()

const { t, lang } = useT()
const clearShortcut = computed(() => ({ keys: 'Escape', label: t('media.selection.keyEscape') }))
const direct = computed(() => props.hasWorkflow && props.steps === undefined && props.canUpdate)
const label = computed(() => chosenText(t, lang.value, props.count, props.scope?.elsewhere ?? 0))
const { reading, selectAll, limited, notesFor } = useSelectionBar({
  area: 'listSelection',
  count: () => props.count,
  scope: () => props.scope,
  onSelectAll: () => emit('selectAll'),
  selectAll: (n) => ({ label: t('list.selectAllHits', { n }), short: t('list.selectAllHitsShort', { n }) }),
})

const onEntries = computed<ChosenAction[]>(() => [
  ...(direct.value
    ? [
        {
          action: 'publish',
          key: 'publish',
          label: t('list.bulkPublish'),
          icon: 'upload' as const,
          run: () => emit('setStatus', true),
        },
        {
          action: 'unpublish',
          key: 'unpublish',
          label: t('list.bulkUnpublish'),
          icon: 'globe-off' as const,
          run: () => emit('setStatus', false),
        },
      ]
    : []),
  ...(props.steps ?? []).map((step) => ({
    action: step.transition,
    key: `step:${step.transition.name}`,
    label: step.label,
    icon: stepIcon({ ...step, name: step.transition.name }),
    run: () => emit('step', step.transition.name),
  })),
  ...(props.canDelete
    ? [
        {
          action: 'delete',
          key: 'delete',
          label: t('list.bulkDelete'),
          icon: 'trash' as const,
          danger: true,
          loading: props.checking === true,
          run: () => emit('delete'),
        },
      ]
    : []),
])
const actions = computed<BulkAction[]>(() => [
  ...selectAll.value,
  ...limited(onEntries.value.map((entry) => ({ ...entry, disabled: props.locked !== undefined }))),
])
const notes = computed(() =>
  props.locked === undefined ? notesFor(onEntries.value) : onEntries.value.length > 0 ? [props.locked] : [],
)
</script>

<template>
  <KestrelUiBulkBar
    :label="label"
    :busy="busy || reading"
    :actions="actions"
    :clear-shortcut="clearShortcut"
    @clear="emit('clear')"
  >
    <template v-if="notes.length" #note>
      <KestrelUiNoteLine v-for="note in notes" :key="note.message" tone="info" as="div" size="sm"
        ><KestrelUiMessageLines :text="note"
      /></KestrelUiNoteLine>
    </template>
  </KestrelUiBulkBar>
</template>
