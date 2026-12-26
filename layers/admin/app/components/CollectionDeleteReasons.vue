<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { MOUNTS_FIELD } from '#kestrel-core/mount-path'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { BatchDeleteReport, BlockedEntry } from '../utils/collection-ops'
import { formatCount } from '../utils/count-format'
import { uniquePages } from '../utils/media-removal'
import { collectionTypeLabel } from '../utils/referrer-label'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useHiddenBelow } from '#kestrel-admin/composables/useHiddenBelow'
import { shareReferrerReads } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import KestrelCollectionDeleteReason from './CollectionDeleteReason.vue'

const props = defineProps<{ report: BatchDeleteReport; chosen?: number; collection?: string; nameOf?: (id: string) => string | undefined; translationOnly?: boolean }>()

const MOST_IN_FULL = 5
const STEP = 20
shareReferrerReads()
const { t, lang } = useT()
const { collections } = useCollections()

const blocked = computed(() => props.report.blocked.length)
const lead = computed(() => {
  if (props.translationOnly) return t('list.deleteAllBlocked')
  if (props.report.count === 1) return null
  if (blocked.value === props.report.count) return t('list.deleteBlockedAll', { n: formatCount(blocked.value, lang.value) })
  const total = formatCount(props.chosen ?? props.report.count, lang.value)
  return blocked.value === 1 ? t('list.deleteReferrersWarnOne', { total }) : t('list.deleteReferrersWarn', { n: formatCount(blocked.value, lang.value), total })
})

const several = computed(() => props.report.count > 1)
const rows = computed(() => several.value && props.collection !== undefined && blocked.value > 0)
const scrolls = computed(() => blocked.value > MOST_IN_FULL)
const drawn = ref(STEP)

function sectionsOf(entry: BlockedEntry) {
  const names = [...new Set(entry.mounts.map((m) => m.collection))]
    .map((name) => collectionTypeLabel(collections.value.find((c) => c.name === name), name, lang.value))
    .join(', ')
  const counted = (key: string, refs: readonly ReferenceTo[]) => {
    const n = uniquePages(refs).length
    return t(`${key}_${pluralRule(lang.value, n)}`, { n: formatCount(n, lang.value) })
  }
  const settings = [...new Set(entry.mounts.map((m) => m.type))].map((type) => ({ type, id: type, fields: [MOUNTS_FIELD] }))
  return [
    ...(entry.mounts.length ? [{ key: 'mount', text: { message: t('list.deleteReasonMount', { names }), fix: t('list.deleteReasonMount.fix') }, refs: settings }] : []),
    ...(entry.links.length ? [{ key: 'link', text: { message: counted('list.deleteReasonLink', entry.links), fix: t('list.deleteReasonLink.fix') }, refs: entry.links }] : []),
    ...(entry.children.length ? [{ key: 'child', text: { message: counted('list.deleteReasonChild', entry.children), fix: t('list.deleteReasonChild.fix') }, refs: entry.children }] : []),
    ...(entry.other ? [{ key: 'other', text: { message: t('list.deleteReasonOther'), fix: t('list.deleteReasonOther.fix') }, refs: entry.others }] : []),
  ]
}

const entries = computed(() => props.report.blocked.slice(0, drawn.value).map((entry) => ({ id: entry.id, title: props.nameOf?.(entry.id) ?? t('common.untitled'), sections: sectionsOf(entry) })))

const listEl = ref<HTMLElement | null>(null)
const below = useHiddenBelow(listEl, '.delete-reasons__entry', () => entries.value)
const hidden = computed(() => (rows.value && scrolls.value ? below.value + blocked.value - entries.value.length : 0))
watch(() => props.report, () => { drawn.value = STEP })
function drawMore() {
  if (rows.value && below.value < MOST_IN_FULL && entries.value.length < blocked.value) drawn.value += STEP
}
watch([below, entries], drawMore, { flush: 'post' })
onMounted(async () => {
  await nextTick()
  drawMore()
})

const warnings = computed(() => ([['broken', 'list.deleteBrokenLinks'], ['unknown', 'list.deleteRefsUndecided']] as const).flatMap(([key, text]) => {
  const refs = props.report[key]
  const n = uniquePages(refs).length
  return n === 0 ? [] : [{ key, text: t(`${text}_${pluralRule(lang.value, n)}`, { n: formatCount(n, lang.value) }), refs }]
}))
</script>

<template>
  <KestrelUiAlert v-if="blocked || warnings.length" variant="warning" live="off" class="delete-reasons">
    <p v-if="blocked && lead" role="alert">{{ lead }}</p>
    <template v-if="!rows">
      <KestrelCollectionDeleteReason v-for="section in entries[0]?.sections ?? []" :key="section.key" :data-reason="section.key" :text="section.text" :refs="section.refs" :spoken="!lead" />
    </template>
    <div v-else ref="listEl" class="delete-reasons__entries" :class="{ 'delete-reasons__entries--many': scrolls }">
      <KestrelUiRowList>
        <li v-for="entry in entries" :key="entry.id" class="delete-reasons__entry">
          <KestrelUiProgressRow :title="entry.title" tone="warning">
            <template #title><KestrelRecordName :name="entry.title"><KestrelUiBreakableText :text="entry.title" /></KestrelRecordName></template>
            <template #details>
              <KestrelCollectionDeleteReason v-for="section in entry.sections" :key="section.key" :data-reason="section.key" :text="section.text" :refs="section.refs" />
            </template>
          </KestrelUiProgressRow>
        </li>
      </KestrelUiRowList>
    </div>
    <p v-if="hidden > 0" class="delete-reasons__more" aria-hidden="true">{{ t('list.publishMore', { n: formatCount(hidden, lang) }) }}</p>
    <KestrelCollectionDeleteReason v-for="(section, i) in warnings" :key="section.key" :data-reason="section.key" :text="section.text" :refs="section.refs" :folded="several" :spoken="!blocked && i === 0" />
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.delete-reasons {
  p { margin: 0; }
}

.delete-reasons__entries { margin-block-start: var(--k-space-8); }

.delete-reasons__entries--many {
  position: relative;
  max-block-size: min(40vh, 20rem);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.delete-reasons .delete-reasons__more {
  margin-block-start: var(--k-space-6);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}

.delete-reasons__entry :deep(.ui-progress-row__title) { white-space: normal; }
.delete-reasons__entry :deep(.record-name) { font-weight: var(--k-weight-semibold); }
</style>
