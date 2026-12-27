<script setup lang="ts">
import { computed, onUnmounted, shallowRef, watch } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import type { JobResult } from '#kestrel-admin/composables/useBulkJobResult'
import type { JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useTrashFollowUp, type TrashMore } from '#kestrel-admin/composables/useTrashFollowUp'
import { findCollection } from '../utils/collections'

const props = defineProps<{ job: BulkJob, origin?: JobOrigin, result: JobResult }>()

const { schema } = useSchema()
const followUp = useTrashFollowUp(computed(() => props.job.collection), computed(() => findCollection(schema.value, props.job.collection)?.fields), (id) => props.origin?.names[id] ?? id)
const more = shallowRef<TrashMore | null>(null)
let latest = 0

async function read(): Promise<void> {
  const mine = ++latest
  const skip = new Set(props.result.failures.flatMap((failure) => [failure.id, ...(failure.translations ?? []).map((part) => part.id)]))
  const { restored } = props.result
  try {
    const found = restored.length === 0 ? null : await followUp.leftOfJob(restored, (id) => props.origin?.names[id], skip)
    if (mine === latest) more.value = found
  } catch {
    if (mine === latest) more.value = null
  }
}

const stop = watch(() => `${props.job.id}|${props.result.restored.map(({ id }) => id).join()}`, () => { void read() }, { immediate: true })
onUnmounted(() => {
  latest += 1
  stop()
})
</script>

<template>
  <KestrelBulkRestoreOffer v-if="more" :collection="job.collection" :more="more" @settled="read" />
</template>
