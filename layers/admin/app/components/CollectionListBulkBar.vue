<script setup lang="ts">
import { computed } from 'vue'
import type { BulkAction } from '../utils/bulk-actions'
import { stepIcon, type BulkStep } from '../utils/workflow-transitions'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  count: number
  hasWorkflow: boolean
  canUpdate: boolean
  canDelete: boolean
  busy: boolean
  checking?: boolean
  steps?: readonly BulkStep[]
}>()
const emit = defineEmits<{ setStatus: [live: boolean]; step: [name: string]; delete: []; clear: [] }>()

const { t } = useT()
const clearShortcut = computed(() => ({ keys: 'Escape', label: t('media.selection.keyEscape') }))
const direct = computed(() => props.hasWorkflow && props.steps === undefined && props.canUpdate)

const actions = computed<BulkAction[]>(() => [
  ...(direct.value
    ? [
        { key: 'publish', label: t('list.bulkPublish'), icon: 'upload' as const, run: () => emit('setStatus', true) },
        { key: 'unpublish', label: t('list.bulkUnpublish'), icon: 'globe-off' as const, run: () => emit('setStatus', false) },
      ]
    : []),
  ...(props.steps ?? []).map((step) => ({
    key: `step:${step.transition.name}`,
    label: step.label,
    icon: stepIcon(step),
    run: () => emit('step', step.transition.name),
  })),
  ...(props.canDelete ? [{ key: 'delete', label: t('list.bulkDelete'), icon: 'trash' as const, danger: true, loading: props.checking === true, run: () => emit('delete') }] : []),
])
</script>

<template>
  <KestrelUiBulkBar :count="count" :busy="busy" :actions="actions" :clear-shortcut="clearShortcut" @clear="emit('clear')" />
</template>
