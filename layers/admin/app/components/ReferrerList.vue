<script setup lang="ts">
import { computed } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import { uniquePages } from '../utils/media-removal'
import { isMountReferrer, referrerHref, referrerKey } from '../utils/referrer-label'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

const LABELLED = 20

const props = defineProps<{ refs: ReferenceTo[]; limit?: number; label?: string }>()
const pages = computed(() => uniquePages(props.refs).sort((a, b) => referrerKey(a).localeCompare(referrerKey(b))))
const labelled = computed(() => (props.limit === undefined ? pages.value : pages.value.slice(0, LABELLED)))
const { collections } = useCollections()
const { displayOf } = useReferrerLabels(labelled)
const { t } = useT()
const mounted = computed(() => new Set(props.refs.filter(isMountReferrer).map(referrerKey)))
const nameOf = (r: ReferenceTo) => (mounted.value.has(referrerKey(r)) ? `${displayOf(r)} · ${t('field.mounts.label')}` : displayOf(r))
const items = computed(() => labelled.value
  .map((r) => ({ key: referrerKey(r), label: nameOf(r), to: referrerHref(r, collections.value), ...(mounted.value.has(referrerKey(r)) ? { icon: 'settings' } : {}) }))
  .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }) || a.key.localeCompare(b.key)))
</script>

<template>
  <KestrelUiReferenceList :items="items" :limit="limit" :label="label" :extra="pages.length - labelled.length" />
</template>
