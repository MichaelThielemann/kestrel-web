<script setup lang="ts">
import { computed } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import { uniquePages } from '../utils/media-removal'
import { referrerHref, referrerKey } from '../utils/referrer-label'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'

const LABELLED = 20

const props = defineProps<{ refs: ReferenceTo[]; limit?: number; label?: string }>()
const pages = computed(() => uniquePages(props.refs).sort((a, b) => referrerKey(a).localeCompare(referrerKey(b))))
const labelled = computed(() => (props.limit === undefined ? pages.value : pages.value.slice(0, LABELLED)))
const { collections } = useCollections()
const { displayOf } = useReferrerLabels(labelled)
const items = computed(() => labelled.value
  .map((r) => ({ key: referrerKey(r), label: displayOf(r), to: referrerHref(r, collections.value) }))
  .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }) || a.key.localeCompare(b.key)))
</script>

<template>
  <KestrelUiReferenceList :items="items" :limit="limit" :label="label" :extra="pages.length - labelled.length" />
</template>
