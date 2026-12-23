<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ReferenceTo, ReferrersAnswer, ReferrersManyAnswer } from '#kestrel-admin/types/api'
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
  if (single.value) return (await api<ReferrersAnswer>(capabilities.route('mediaReferrers', { id }))).referrers
  const found = await api<ReferrersManyAnswer>(capabilities.route('mediaReferrersMany'), { query: { ids: id } })
  return found.referrers[id] ?? []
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
function retry(): void {
  if (props.fileId) void load(props.fileId)
}
const heading = computed(() => (pages.value === 0 ? t('media.usage.none') : countMessage(t, 'media.usage.count', pages.value)))
</script>

<template>
  <section v-if="available" class="media-usage" data-test="media-usage-section" :aria-busy="(!refs && !failed) || undefined">
    <h3 class="media-usage__title">{{ t('media.usage.column') }}</h3>
    <KestrelUiAlert v-if="failed" variant="warning" data-test="media-usage-section-failed">
      <span class="media-usage__failed">{{ t('media.usage.failed') }}<KestrelUiButton size="sm" variant="secondary" icon="rotate-cw" @click="retry">{{ t('media.usage.retry') }}</KestrelUiButton></span>
    </KestrelUiAlert>
    <p v-else-if="!refs" class="media-usage__note" role="status">{{ t('media.usage.loading') }}</p>
    <template v-else>
      <p class="media-usage__count" :class="{ 'media-usage__count--none': !pages }" data-test="media-usage-count">{{ heading }}</p>
      <KestrelReferrerList v-if="refs.length" :refs="refs" />
    </template>
  </section>
</template>

<style lang="scss" scoped>
.media-usage {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
  min-width: 0;
  padding-block: var(--k-space-12);
  border-block: var(--k-line) solid var(--k-border);
}
.media-usage__failed { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--k-space-8); }
.media-usage__count {
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
.media-usage__count--none { color: var(--k-text-secondary); font-style: italic; }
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
