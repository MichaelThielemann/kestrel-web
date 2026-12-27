<script setup lang="ts">
import type { TextOriginKind } from '../utils/text-origin'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ kind: TextOriginKind | null }>()
const { t } = useT()
</script>

<template>
  <KestrelUiBadge v-if="kind" variant="info" icon="sparkles" :data-origin="kind">{{
    t(`mediaSuggest.origin.${kind}`)
  }}</KestrelUiBadge>
</template>
