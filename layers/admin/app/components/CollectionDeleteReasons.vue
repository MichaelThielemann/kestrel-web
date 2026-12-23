<script setup lang="ts">
import { computed } from 'vue'
import { MOUNTS_FIELD } from '#kestrel-core/mount-path'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { BatchDeleteReport, BlockedEntry } from '../utils/collection-ops'
import { collectionTypeLabel } from '../utils/referrer-label'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ report: BatchDeleteReport; collection?: string; translationOnly?: boolean }>()

const PREVIEW = 5
const { t, lang } = useT()
const { collections } = useCollections()

const blocked = computed(() => props.report.blocked.length)
const lead = computed(() => {
  if (props.translationOnly) return t('list.deleteAllBlocked')
  if (props.report.count === 1) return t('list.deleteBlockedOne')
  if (blocked.value === props.report.count) return t('list.deleteBlockedAll', { n: blocked.value })
  return blocked.value === 1 ? t('list.deleteReferrersWarnOne') : t('list.deleteReferrersWarn', { n: blocked.value })
})

const records = computed((): ReferenceTo[] => {
  const type = props.collection
  return type === undefined || props.report.count === 1 ? [] : props.report.blocked.map((entry) => ({ type, id: entry.id, fields: [] }))
})
const { labelOf } = useReferrerLabels(records)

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

const entries = computed(() => props.report.blocked.map((entry, i) => ({
  id: entry.id,
  title: records.value[i] ? labelOf(records.value[i]) : '',
  sections: sectionsOf(entry),
})))
const rows = computed(() => records.value.length > 0)

const warnings = computed(() => [
  ...(props.report.broken.length ? [{ key: 'broken', text: t('list.deleteBrokenLinks'), refs: props.report.broken }] : []),
  ...(props.report.unknown.length ? [{ key: 'unknown', text: t('list.deleteRefsUndecided'), refs: props.report.unknown }] : []),
])
</script>

<template>
  <KestrelUiAlert v-if="blocked || warnings.length" variant="warning" live="off" class="delete-reasons">
    <p v-if="blocked" role="alert">{{ lead }}</p>
    <template v-if="!rows">
      <div v-for="section in entries[0]?.sections ?? []" :key="section.key" class="delete-reasons__section" :data-reason="section.key">
        <p>{{ section.text }}</p>
        <KestrelReferrerList v-if="section.refs.length" :refs="section.refs" :limit="PREVIEW" />
      </div>
    </template>
    <ul v-else class="delete-reasons__entries" role="list">
      <li v-for="entry in entries" :key="entry.id" class="delete-reasons__entry">
        <KestrelUiProgressRow :title="entry.title" tone="warning">
          <template #details>
            <div v-for="section in entry.sections" :key="section.key" class="delete-reasons__section" :data-reason="section.key">
              <p>{{ section.text }}</p>
              <KestrelReferrerList v-if="section.refs.length" :refs="section.refs" :limit="PREVIEW" />
            </div>
          </template>
        </KestrelUiProgressRow>
      </li>
    </ul>
    <div v-for="(section, i) in warnings" :key="section.key" class="delete-reasons__section" :data-reason="section.key">
      <p :role="!blocked && i === 0 ? 'alert' : undefined">{{ section.text }}</p>
      <KestrelReferrerList :refs="section.refs" :limit="PREVIEW" />
    </div>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.delete-reasons {
  p { margin: 0; }
}

.delete-reasons__entries {
  margin: var(--k-space-8) 0 0;
  padding: 0;
  list-style: none;
}

.delete-reasons__entry + .delete-reasons__entry { border-top: 1px solid var(--k-border); }

.delete-reasons__entry :deep(.ui-progress-row__title) {
  font-weight: var(--k-weight-semibold);
  white-space: normal;
  overflow-wrap: anywhere;
}

.delete-reasons__section {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  margin-block-start: var(--k-space-8);
}

.delete-reasons__section:first-child { margin-block-start: 0; }
</style>
