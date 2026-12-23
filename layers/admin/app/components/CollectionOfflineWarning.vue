<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

defineProps<{ count: number }>()
const { t, lang } = useT()
</script>

<template>
  <KestrelUiAlert v-if="count > 0" variant="warning">{{ t(`list.offline_${pluralRule(lang, count)}`, { n: count }) }}</KestrelUiAlert>
</template>
