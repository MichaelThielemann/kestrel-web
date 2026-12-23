<script setup lang="ts">
import { computed } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const props = withDefaults(defineProps<{ count: number, unknown?: number, single?: boolean, languages?: readonly string[] }>(), { unknown: 0, single: false, languages: () => [] })
const { t, lang } = useT()

const form = (n: number) => (props.single ? 'single' : pluralRule(lang.value, n))
const offline = computed(() => {
  const locales = props.languages.map((locale) => locale.toUpperCase()).join(', ')
  const n = props.count
  return locales === '' ? t(`list.offline_${form(n)}`, { n }) : t(`list.offlineIn_${form(n)}`, { n, locales })
})
</script>

<template>
  <KestrelUiAlert v-if="count > 0" variant="warning">{{ offline }}</KestrelUiAlert>
  <KestrelUiAlert v-if="unknown > 0" variant="info">{{ t(`list.stateUnknown_${form(unknown)}`, { n: unknown }) }}</KestrelUiAlert>
</template>
