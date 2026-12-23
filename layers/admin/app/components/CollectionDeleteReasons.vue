<script setup lang="ts">
import { computed } from 'vue'
import { MOUNTS_FIELD } from '#kestrel-core/mount-path'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { BatchDeleteReport } from '../utils/collection-ops'
import { collectionTypeLabel } from '../utils/referrer-label'
import { useCollections } from '#kestrel-admin/composables/useCollections'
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

const entries = (ids: readonly string[]): ReferenceTo[] => {
  const type = props.collection
  return type === undefined ? [] : ids.map((id) => ({ type, id, fields: [] }))
}
const staying = computed(() => (props.report.count > 1 && blocked.value < props.report.count ? entries(props.report.blocked) : []))

const mounted = computed(() => [...new Set(props.report.reasons.mounts.map((m) => m.collection))]
  .map((name) => collectionTypeLabel(collections.value.find((c) => c.name === name), name, lang.value))
  .join(', '))
const mountRefs = computed((): ReferenceTo[] => [
  ...(props.report.count > 1 ? entries([...new Set(props.report.reasons.mounts.map((m) => m.id))]) : []),
  ...[...new Set(props.report.reasons.mounts.map((m) => m.type))].map((type) => ({ type, id: type, fields: [MOUNTS_FIELD] })),
])

const sections = computed(() => {
  const { links, children, mounts, other, others } = props.report.reasons
  return [
    ...(links.length ? [{ key: 'link', text: t('list.deleteReasonLink'), refs: links }] : []),
    ...(children.length ? [{ key: 'child', text: t('list.deleteReasonChild'), refs: children }] : []),
    ...(mounts.length ? [{ key: 'mount', text: t(props.report.count > 1 ? 'list.deleteReasonMountPages' : 'list.deleteReasonMount', { names: mounted.value }), refs: mountRefs.value }] : []),
    ...(other ? [{ key: 'other', text: t('list.deleteReasonOther'), refs: others }] : []),
  ]
})

const warnings = computed(() => [
  ...(props.report.broken.length ? [{ key: 'broken', text: t('list.deleteBrokenLinks'), refs: props.report.broken }] : []),
  ...(props.report.unknown.length ? [{ key: 'unknown', text: t('list.deleteRefsUndecided'), refs: props.report.unknown }] : []),
])
</script>

<template>
  <KestrelUiAlert v-if="blocked || warnings.length" variant="warning" class="delete-reasons">
    <template v-if="blocked">
      <p>{{ lead }}</p>
      <div v-if="staying.length" class="delete-reasons__section" data-reason="staying">
        <p>{{ t('list.deleteStaying') }}</p>
        <KestrelReferrerList :refs="staying" :limit="PREVIEW" />
      </div>
    </template>
    <div v-for="section in [...(blocked ? sections : []), ...warnings]" :key="section.key" class="delete-reasons__section" :data-reason="section.key">
      <p>{{ section.text }}</p>
      <KestrelReferrerList v-if="section.refs.length" :refs="section.refs" :limit="PREVIEW" />
    </div>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.delete-reasons {
  p { margin: 0; }
}

.delete-reasons__section {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  margin-block-start: var(--k-space-8);
}

.delete-reasons__section:first-child { margin-block-start: 0; }
</style>
