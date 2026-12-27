<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ReferenceTo, ReferrersAnswer, ReferrersManyAnswer } from '#kestrel-admin/types/api'
import { formatCount } from '../utils/count-format'
import { countMessage } from '../utils/count-message'
import { uniquePages } from '../utils/media-removal'
import type { ApiClient } from '../actions/types'
import { apiErrorDisplay } from '../utils/api-failure'
import { pluralRule } from '../utils/validation-text'
import { askingAs } from '../utils/asking-as'
import type { DisplayText } from '../utils/display-text'
import { pauseOf, pauseShort, type ServerPause } from '../utils/server-pause'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { usePauseRetry } from '#kestrel-admin/composables/usePauseRetry'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ fileId: string | null; open: boolean; saidAbove?: boolean }>()
const { t, lang } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()

const single = computed(() => capabilities.has('mediaReferrers'))
const available = computed(() => single.value || capabilities.has('mediaReferrersMany'))
const use = ref<{ refs: ReferenceTo[], total: number, hidden: number } | null>(null)
const refs = computed(() => use.value?.refs ?? null)
const failure = ref<DisplayText | null>(null)
const pause = ref<ServerPause | null>(null)
let request = 0

const useOf = (refs: ReferenceTo[], total = uniquePages(refs).length, hidden = 0) => ({ refs, total, hidden })

async function lookUp(id: string, client: ApiClient): Promise<NonNullable<typeof use.value>> {
  if (single.value) {
    const { referrers, total, hidden } = await client<ReferrersAnswer>(capabilities.route('mediaReferrers', { id }))
    return useOf(referrers, total, hidden)
  }
  const found = await client<ReferrersManyAnswer>(capabilities.route('mediaReferrersMany'), { query: { ids: id } })
  return useOf(found.referrers[id] ?? [], found.total?.[id], found.hidden?.[id])
}

async function load(id: string, quiet = false, background?: boolean): Promise<void> {
  const mine = ++request
  if (!quiet) {
    use.value = null
    failure.value = null
  }
  try {
    const found = await lookUp(id, askingAs(api, background))
    if (mine !== request) return
    use.value = found
    failure.value = null
    pause.value = null
  } catch (e) {
    if (mine !== request) return
    failure.value = apiErrorDisplay(t, e, t('media.usage.failed'))
    pause.value = pauseOf(toApiError(e))
  }
}

usePauseRetry(() => pause.value, (background) => (props.fileId ? load(props.fileId, true, background) : undefined))

watch(() => [props.open, props.fileId] as const, ([open, id]) => {
  pause.value = null
  if (open && id && available.value) void load(id)
  else request++
}, { immediate: true })

const pages = computed(() => use.value?.total ?? 0)
function retry(): void {
  if (props.fileId) void load(props.fileId)
}
const heading = computed(() => {
  if (!refs.value || failure.value) return t('media.usage.column')
  return pages.value === 0 ? t('media.usage.none') : countMessage(t, 'media.usage.count', pages.value)
})
</script>

<template>
  <section v-if="available" class="media-usage" data-test="media-usage-section" :aria-busy="(!refs && !failure) || undefined">
    <h3 class="media-usage__title" :data-test="refs && !failure ? 'media-usage-count' : undefined">{{ heading }}</h3>
    <p v-if="saidAbove && pause" class="media-usage__above">{{ pauseShort(t, pause) }}</p>
    <KestrelPauseAlert v-else files :pause="pause" :text="failure" data-test="media-usage-section-failed" @again="retry">
      <template #actions><KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" @click="retry">{{ t('media.usage.retry') }}</KestrelUiButton></template>
    </KestrelPauseAlert>
    <KestrelUiLoadingText v-if="!failure && !refs && !(saidAbove && pause)">{{ t('media.usage.loading') }}</KestrelUiLoadingText>
    <KestrelReferrerList v-else-if="refs?.length && !failure" :refs="refs" variant="rows" />
    <p v-if="use?.hidden && !failure" class="media-usage__above">{{ t(`list.deleteUsedHidden_${pluralRule(lang, use.hidden)}`, { n: formatCount(use.hidden, lang) }) }}</p>
  </section>
</template>

<style lang="scss" scoped>
.media-usage {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-2);
  min-width: 0;
}
.media-usage__above {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
.media-usage__title {
  display: flex;
  align-items: center;
  min-block-size: var(--k-h-target-min);
  margin: 0;
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  font-weight: var(--k-weight-semibold);
  color: var(--k-text-secondary);
}
</style>
