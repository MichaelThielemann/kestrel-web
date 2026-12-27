<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { StartFailure } from '#kestrel-admin/composables/useBulkStart'

defineProps<{ failure: StartFailure }>()

const root = ref<HTMLElement | null>(null)
onMounted(() => {
  root.value?.scrollIntoView?.({ block: 'nearest' })
})
</script>

<template>
  <div ref="root">
    <KestrelSessionExpiredNotice v-if="failure.signedOut" />
    <KestrelUiAlert v-else :variant="failure.refused ? 'warning' : 'error'"
      ><KestrelUiMessageLines :text="failure.text"
    /></KestrelUiAlert>
  </div>
</template>
