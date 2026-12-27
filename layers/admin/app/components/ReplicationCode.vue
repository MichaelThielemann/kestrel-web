<script setup lang="ts">
import { breakIdParts } from '#kestrel-admin/utils/break-parts'

defineProps<{ value: string; plain?: boolean }>()
</script>

<template>
  <KestrelUiCode class="replication-code" :plain="plain"
    ><template v-for="(part, n) in breakIdParts(String(value))" :key="n">{{ part }}<wbr /></template
  ></KestrelUiCode>
</template>
