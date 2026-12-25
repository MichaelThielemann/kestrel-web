<script setup lang="ts">
import { computed, ref } from 'vue'
import { MOUNTS_FIELD } from '#kestrel-core/mount-path'
import type { BatchDeleteReport, BlockedEntry } from '../utils/collection-ops'
import { formatCount } from '../utils/count-format'
import { uniquePages } from '../utils/media-removal'
import { collectionTypeLabel } from '../utils/referrer-label'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useHiddenBelow } from '#kestrel-admin/composables/useHiddenBelow'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import KestrelCollectionDeleteReason from './CollectionDeleteReason.vue'

const props = defineProps<{ report: BatchDeleteReport; collection?: string; nameOf?: (id: string) => string | undefined; translationOnly?: boolean }>()

const MOST_OPEN = 5
const { t, lang } = useT()
const { collections } = useCollections()

const blocked = computed(() => props.report.blocked.length)
const lead = computed(() => {
  if (props.translationOnly) return t('list.deleteAllBlocked')
  if (props.report.count === 1) return t('list.deleteBlockedOne')
  if (blocked.value === props.report.count) return t('list.deleteBlockedAll', { n: formatCount(blocked.value, lang.value) })
  return blocked.value === 1 ? t('list.deleteReferrersWarnOne') : t('list.deleteReferrersWarn', { n: formatCount(blocked.value, lang.value) })
})

const several = computed(() => props.report.count > 1)
const rows = computed(() => several.value && props.collection !== undefined && blocked.value > 0)
const folded = computed(() => blocked.value > MOST_OPEN)
const opened = ref<ReadonlySet<string>>(new Set())
function toggle(id: string, open: boolean) {
  opened.value = new Set(open ? [...opened.value, id] : [...opened.value].filter((other) => other !== id))
}

function sectionsOf(entry: BlockedEntry) {
  const names = [...new Set(entry.mounts.map((m) => m.collection))]
    .map((name) => collectionTypeLabel(collections.value.find((c) => c.name === name), name, lang.value))
    .join(', ')
  const settings = [...new Set(entry.mounts.map((m) => m.type))].map((type) => ({ type, id: type, fields: [MOUNTS_FIELD] }))
  return [
    ...(entry.mounts.length ? [{ key: 'mount', text: t('list.deleteReasonMount', { names }), refs: settings }] : []),
    ...(entry.links.length ? [{ key: 'link', text: t('list.deleteReasonLink'), refs: entry.links }] : []),
    ...(entry.children.length ? [{ key: 'child', text: t('list.deleteReasonChild'), refs: entry.children }] : []),
    ...(entry.other ? [{ key: 'other', text: t('list.deleteReasonOther'), refs: entry.others }] : []),
  ]
}

const entries = computed(() => props.report.blocked.map((entry) => ({ id: entry.id, title: props.nameOf?.(entry.id) ?? t('common.untitled'), sections: sectionsOf(entry) })))

const listEl = ref<HTMLElement | null>(null)
const below = useHiddenBelow(listEl, '.delete-reasons__entry', () => [entries.value, opened.value])

const warnings = computed(() => ([['broken', 'list.deleteBrokenLinks'], ['unknown', 'list.deleteRefsUndecided']] as const).flatMap(([key, text]) => {
  const refs = props.report[key]
  const n = uniquePages(refs).length
  return n === 0 ? [] : [{ key, text: t(`${text}_${pluralRule(lang.value, n)}`, { n: formatCount(n, lang.value) }), refs }]
}))
</script>

<template>
  <KestrelUiAlert v-if="blocked || warnings.length" variant="warning" live="off" class="delete-reasons">
    <p v-if="blocked" role="alert">{{ lead }}</p>
    <template v-if="!rows">
      <KestrelCollectionDeleteReason v-for="section in entries[0]?.sections ?? []" :key="section.key" :data-reason="section.key" :text="section.text" :refs="section.refs" />
    </template>
    <div v-else ref="listEl" class="delete-reasons__entries" :class="{ 'delete-reasons__entries--many': folded }">
      <KestrelUiRowList>
        <li v-for="entry in entries" :key="entry.id" class="delete-reasons__entry">
          <KestrelUiDisclosure v-if="folded" :open="opened.has(entry.id)" @update:open="(open) => toggle(entry.id, open)">
            <template #summary>{{ entry.title }}</template>
            <template v-if="opened.has(entry.id)">
              <KestrelCollectionDeleteReason v-for="section in entry.sections" :key="section.key" :data-reason="section.key" :text="section.text" :refs="section.refs" />
            </template>
          </KestrelUiDisclosure>
          <KestrelUiProgressRow v-else :title="entry.title" tone="warning">
            <template #details>
              <KestrelCollectionDeleteReason v-for="section in entry.sections" :key="section.key" :data-reason="section.key" :text="section.text" :refs="section.refs" />
            </template>
          </KestrelUiProgressRow>
        </li>
      </KestrelUiRowList>
    </div>
    <p v-if="below > 0" class="delete-reasons__more" aria-hidden="true">{{ t('list.publishMore', { n: formatCount(below, lang) }) }}</p>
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

.delete-reasons__entry :deep(.ui-progress-row__title) {
  font-weight: var(--k-weight-semibold);
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
