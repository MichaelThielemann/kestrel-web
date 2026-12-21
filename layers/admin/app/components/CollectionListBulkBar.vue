<script setup lang="ts">
import { computed } from 'vue'
import type { BulkStep } from '../utils/workflow-transitions'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  count: number
  hasWorkflow: boolean
  canUpdate: boolean
  canDelete: boolean
  busy: boolean
  steps?: readonly BulkStep[]
}>()
const emit = defineEmits<{ setStatus: [live: boolean]; step: [name: string]; delete: []; clear: [] }>()

const { t } = useT()
const direct = computed(() => props.hasWorkflow && props.steps === undefined && props.canUpdate)
</script>

<template>
  <KestrelUiBulkBar :label="t('list.selected', { n: count })" :clear-label="t('list.clearSelection')" :busy="busy" @clear="emit('clear')">
    <template v-if="direct">
      <KestrelUiButton type="button" size="sm" variant="secondary" icon="upload" :disabled="busy" @click="emit('setStatus', true)">{{ t('list.bulkPublish') }}</KestrelUiButton>
      <KestrelUiButton type="button" size="sm" variant="secondary" icon="undo" :disabled="busy" @click="emit('setStatus', false)">{{ t('list.bulkUnpublish') }}</KestrelUiButton>
    </template>
    <KestrelUiButton v-for="step in steps ?? []" :key="step.transition.name" type="button" size="sm" variant="secondary" :icon="step.toLive ? 'upload' : undefined" :disabled="busy" @click="emit('step', step.transition.name)">{{ step.label }}</KestrelUiButton>
    <KestrelUiButton v-if="canDelete" type="button" size="sm" variant="danger" icon="trash" :disabled="busy" @click="emit('delete')">{{ t('list.bulkDelete') }}</KestrelUiButton>
  </KestrelUiBulkBar>
</template>
