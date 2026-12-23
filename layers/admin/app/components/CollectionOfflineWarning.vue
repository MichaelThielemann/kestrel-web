<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

withDefaults(defineProps<{ count: number, unknown?: number }>(), { unknown: 0 })
const { t, lang } = useT()
</script>

<template>
  <KestrelUiAlert v-if="count > 0" variant="warning">{{ t(`list.offline_${pluralRule(lang, count)}`, { n: count }) }}</KestrelUiAlert>
  <KestrelUiAlert v-if="unknown > 0" variant="info">{{ t(`list.stateUnknown_${pluralRule(lang, unknown)}`, { n: unknown }) }}</KestrelUiAlert>
</template>
