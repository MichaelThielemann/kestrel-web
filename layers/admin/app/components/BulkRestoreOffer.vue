<script setup lang="ts">
import { computed } from 'vue'
import type { TrashMore } from '#kestrel-admin/composables/useTrashFollowUp'
import { useCollectionTrash } from '#kestrel-admin/composables/useCollectionTrash'
import { noteWrittenBeside } from '#kestrel-admin/composables/useJobReload'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { trashComesBack } from '../utils/collection-trash'
import { findCollection } from '../utils/collections'

const props = defineProps<{ collection: string, more: TrashMore }>()
const emit = defineEmits<{ settled: [] }>()

const { t } = useT()
const { schema } = useSchema()
const definition = computed(() => findCollection(schema.value, props.collection))
const trash = useCollectionTrash(computed(() => props.collection), {
  fields: computed(() => definition.value?.fields),
  workflow: computed(() => definition.value?.workflow),
  comesBack: computed(() => trashComesBack(definition.value?.transitions, definition.value?.workflow)),
  onSettled: () => {
    noteWrittenBeside([props.collection, 'media'])
    emit('settled')
  },
})
const offered = computed(() => props.more.restorable.translations.length + props.more.restorable.files.length > 0)
</script>

<template>
  <div class="ui-dialog__stack">
    <KestrelCollectionTrashMore :more="more" />
    <div v-if="offered">
      <KestrelUiButton variant="primary" :loading="trash.busy.value" :disabled="trash.busy.value" @click="trash.restoreLeft(more)">{{ t('trash.more.confirm') }}</KestrelUiButton>
    </div>
    <KestrelCollectionTrashDialog :state="trash.dialog.value" :busy="trash.busy.value" @confirm="trash.confirm" @cancel="trash.cancel" />
  </div>
</template>
