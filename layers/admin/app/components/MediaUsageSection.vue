<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import { countMessage, uniquePages } from '../utils/media-removal'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ fileId: string | null; open: boolean }>()
const { t } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()

const single = computed(() => capabilities.has('mediaReferrers'))
const available = computed(() => single.value || capabilities.has('mediaReferrersMany'))
const refs = ref<ReferenceTo[] | null>(null)
const failed = ref(false)
let request = 0

async function lookUp(id: string): Promise<ReferenceTo[]> {
  if (single.value) return await api<ReferenceTo[]>(capabilities.route('mediaReferrers', { id }))
  const found = await api<Record<string, ReferenceTo[] | undefined>>(capabilities.route('mediaReferrersMany'), { query: { ids: id } })
  return found[id] ?? []
}

async function load(id: string): Promise<void> {
  const mine = ++request
  refs.value = null
  failed.value = false
  try {
    const found = await lookUp(id)
    if (mine === request) refs.value = found
  } catch {
    if (mine === request) failed.value = true
  }
}

watch(() => [props.open, props.fileId] as const, ([open, id]) => {
  if (open && id && available.value) void load(id)
  else request++
}, { immediate: true })

const pages = computed(() => (refs.value ? uniquePages(refs.value).length : 0))
const heading = computed(() => (pages.value === 0 ? t('media.usage.none') : countMessage(t, 'media.usage.count', pages.value)))
</script>

<template>
  <section v-if="available" class="media-usage" data-test="media-usage-section" :aria-busy="(!refs && !failed) || undefined">
    <h3 class="media-usage__title">{{ refs ? heading : t('media.usage.column') }}</h3>
    <p v-if="failed" class="media-usage__note">{{ t('media.usage.failed') }}</p>
    <p v-else-if="!refs" class="media-usage__note" role="status">{{ t('media.usage.loading') }}</p>
    <KestrelReferrerList v-else-if="refs.length" :refs="refs" />
  </section>
</template>

<style lang="scss" scoped>
.media-usage {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
  min-width: 0;
  padding-block-start: var(--k-space-12);
  border-block-start: var(--k-line) solid var(--k-border);
}
.media-usage__title {
  margin: 0;
  font-size: var(--k-text-lg);
  line-height: var(--k-leading-lg);
  font-weight: var(--k-weight-semibold);
  color: var(--k-text);
}
.media-usage__note {
  margin: 0;
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-secondary);
}
</style>
