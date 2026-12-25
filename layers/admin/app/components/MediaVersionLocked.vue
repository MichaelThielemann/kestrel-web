<script setup lang="ts">
import type { FailureParts } from '../utils/display-text'

defineProps<{ reason: FailureParts }>()
</script>

<template>
  <KestrelUiAlert live="off"><KestrelUiMessageLines :text="reason" /></KestrelUiAlert>
</template>
