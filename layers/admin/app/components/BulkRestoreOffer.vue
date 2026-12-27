<script setup lang="ts">
import { computed, onUnmounted, watch } from 'vue'
import type { TrashMore } from '#kestrel-admin/composables/useTrashFollowUp'
import { useCollectionTrash } from '#kestrel-admin/composables/useCollectionTrash'
import { noteWrittenBeside } from '#kestrel-admin/composables/useJobReload'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { trashComesBack } from '../utils/collection-trash'
import { findCollection } from '../utils/collections'
import { SCANNED, type RestoreOffer } from '../utils/restore-left'

const props = defineProps<{ collection: string; more: TrashMore }>()
const emit = defineEmits<{ settled: []; offer: [offer: RestoreOffer | null] }>()

const { t } = useT()
const { schema } = useSchema()
const definition = computed(() => findCollection(schema.value, props.collection))
const trash = useCollectionTrash(
  computed(() => props.collection),
  {
    fields: computed(() => definition.value?.fields),
    workflow: computed(() => definition.value?.workflow),
    comesBack: computed(() => trashComesBack(definition.value?.transitions, definition.value?.workflow)),
    onSettled: () => {
      noteWrittenBeside([props.collection, 'media'])
      emit('settled')
    },
  },
)
const offered = computed(() => props.more.restorable.translations.length + props.more.restorable.files.length > 0)
const stopOffer = watch(
  [offered, trash.busy],
  ([is, busy]) => {
    emit(
      'offer',
      is
        ? {
            busy,
            run: () => {
              void trash.restoreLeft(props.more)
            },
          }
        : null,
    )
  },
  { immediate: true },
)
onUnmounted(() => {
  stopOffer()
  emit('offer', null)
})
</script>

<template>
  <div class="ui-dialog__stack">
    <KestrelCollectionTrashMore :more="more" />
    <KestrelUiAlert v-for="{ key, to } in more.unchecked" :key="key" variant="warning" data-test="trash-left-partial">
      <KestrelUiMessageLines
        :text="{
          message: t(key === 'files' ? 'trash.more.partialFiles' : 'trash.more.partial', { n: SCANNED }),
          fix: t('trash.more.partial.fix'),
        }"
      />
      <template #actions
        ><KestrelUiButton size="sm" :to="to">{{
          t(key === 'files' ? 'trash.more.openFileTrash' : 'trash.more.openTrash')
        }}</KestrelUiButton></template
      >
    </KestrelUiAlert>
    <KestrelUiAlert v-if="trash.error.value" variant="error">
      <KestrelUiMessageLines :text="trash.error.value" />
      <template #actions
        ><KestrelUiButton size="sm" icon="rotate-cw" @click="trash.load()">{{
          t('common.retry')
        }}</KestrelUiButton></template
      >
    </KestrelUiAlert>
    <KestrelCollectionTrashDialog
      :state="trash.dialog.value"
      :busy="trash.busy.value"
      @confirm="trash.confirm"
      @cancel="trash.cancel"
    />
  </div>
</template>
