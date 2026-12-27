<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import type { BulkJob, BulkJobDetail, BulkJobFailure } from '#kestrel-admin/types/api'
import type { RestoreOffer } from '../utils/restore-left'
import type { JobResult } from '#kestrel-admin/composables/useBulkJobResult'
import { useBulkJobs, type JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { useTrashFollowUp, type TrashMore } from '#kestrel-admin/composables/useTrashFollowUp'
import { apiErrorDisplay } from '../utils/api-failure'
import { findCollection } from '../utils/collections'
import type { DisplayText } from '../utils/display-text'

const PAGE = 100

const props = defineProps<{ job: BulkJob; origin?: JobOrigin; result: JobResult }>()
const emit = defineEmits<{ offer: [offer: RestoreOffer | null] }>()

const { t } = useT()
const { schema } = useSchema()
const api = useAdminApi()
const capabilities = useCapabilities()
const jobs = useBulkJobs()
const followUp = useTrashFollowUp(
  computed(() => props.job.collection),
  computed(() => findCollection(schema.value, props.job.collection)?.fields),
  (id) => props.origin?.names[id] ?? id,
)
const more = shallowRef<TrashMore | null>(null)
const error = ref<DisplayText | null>(null)
const loading = ref(false)
let latest = 0

async function reported(): Promise<readonly BulkJobFailure[]> {
  const failures = [...props.result.failures]
  for (let offset = failures.length; offset < props.job.failed; offset += PAGE) {
    const page = await api<BulkJobDetail>(capabilities.route('readBulkJob', { id: props.job.id }), {
      query: { limit: PAGE, offset },
      background: true,
    })
    failures.push(...page.failures.items)
  }
  return failures
}

async function read(): Promise<void> {
  const mine = ++latest
  loading.value = true
  try {
    const skip = new Set(
      (await reported()).flatMap((failure) => [failure.id, ...(failure.translations ?? []).map((part) => part.id)]),
    )
    const found = await followUp.leftOfJob(props.result.restored, (id) => props.origin?.names[id], skip)
    if (mine !== latest) return
    more.value = found
    error.value = null
    const partialOnly = found !== null && found.translations.length + found.files.length === 0
    jobs.noteTrashLeft(props.job.id, found === null ? null : partialOnly ? 'unchecked' : 'left')
  } catch (e) {
    if (mine !== latest) return
    more.value = null
    error.value = apiErrorDisplay(t, e, t('trash.more.unread'))
    jobs.noteTrashLeft(props.job.id, 'unchecked')
  } finally {
    if (mine === latest) loading.value = false
  }
}

const stop = watch(
  () =>
    [props.job.id, ...props.result.restored.map(({ id }) => id), ...props.result.failures.map(({ id }) => id)].join(),
  () => {
    void read()
  },
  { immediate: true },
)
onUnmounted(() => {
  latest += 1
  stop()
})
</script>

<template>
  <KestrelUiAlert v-if="error" variant="error" data-test="trash-left-unread">
    <KestrelUiMessageLines :text="error" />
    <template #actions
      ><KestrelUiButton size="sm" icon="rotate-cw" :loading="loading" @click="read">{{
        t('common.retry')
      }}</KestrelUiButton></template
    >
  </KestrelUiAlert>
  <KestrelBulkRestoreOffer
    v-else-if="more"
    :collection="job.collection"
    :more="more"
    @settled="read"
    @offer="emit('offer', $event)"
  />
</template>
