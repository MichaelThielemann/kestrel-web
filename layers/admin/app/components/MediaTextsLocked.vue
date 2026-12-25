<script setup lang="ts">
import { computed } from 'vue'
import { versionUnknownText } from '../utils/media-meta'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const reason = computed(() => versionUnknownText(t))
</script>

<template>
  <KestrelUiAlert live="off" data-test="media-texts-locked"><KestrelUiMessageLines :text="reason" /></KestrelUiAlert>
</template>
