<script setup lang="ts">
import { computed } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import { referrerPath } from '../utils/referrer-label'

const props = defineProps<{ refs: ReferenceTo[]; limit?: number }>()
const shown = computed(() => (props.limit === undefined ? props.refs : props.refs.slice(0, props.limit)))
const { labelOf } = useReferrerLabels(shown)
const items = computed(() => props.refs.map((r) => ({ key: `${r.type}/${r.id}/${r.field}`, label: labelOf(r), to: referrerPath(r) })))
</script>

<template>
  <KestrelUiReferenceList :items="items" :limit="limit" />
</template>
