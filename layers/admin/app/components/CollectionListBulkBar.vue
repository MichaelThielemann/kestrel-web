<script setup lang="ts">
import { computed } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  count: number
  hasWorkflow: boolean
  canUpdate: boolean
  canDelete: boolean
  busy: boolean
  steps?: { publish: boolean, unpublish: boolean }
}>()
const emit = defineEmits<{ setStatus: [live: boolean]; delete: []; clear: [] }>()

const { t } = useT()
const showPublish = computed(() => props.hasWorkflow && (props.steps === undefined ? props.canUpdate : props.steps.publish))
const showUnpublish = computed(() => props.hasWorkflow && (props.steps === undefined ? props.canUpdate : props.steps.unpublish))
</script>

<template>
  <KestrelUiBulkBar :label="t('list.selected', { n: count })" :clear-label="t('list.clearSelection')" :busy="busy" @clear="emit('clear')">
    <KestrelUiButton v-if="showPublish" type="button" size="sm" variant="secondary" icon="upload" :disabled="busy" @click="emit('setStatus', true)">{{ t('list.bulkPublish') }}</KestrelUiButton>
    <KestrelUiButton v-if="showUnpublish" type="button" size="sm" variant="secondary" icon="undo" :disabled="busy" @click="emit('setStatus', false)">{{ t('list.bulkUnpublish') }}</KestrelUiButton>
    <KestrelUiButton v-if="canDelete" type="button" size="sm" variant="danger" icon="trash" :disabled="busy" @click="emit('delete')">{{ t('list.bulkDelete') }}</KestrelUiButton>
  </KestrelUiBulkBar>
</template>
