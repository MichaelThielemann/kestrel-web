<script setup lang="ts">
import { computed } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { formatCount } from '../utils/count-format'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const props = withDefaults(
  defineProps<{ count: number; unknown?: number; single?: boolean; languages?: readonly string[] }>(),
  { unknown: 0, single: false, languages: () => [] },
)
const { t, lang } = useT()

const form = (n: number) => (props.single ? 'single' : pluralRule(lang.value, n))
const offline = computed(() => {
  const locales = props.languages.map((locale) => locale.toUpperCase()).join(', ')
  const n = formatCount(props.count, lang.value)
  const rule = form(props.count)
  return locales === '' ? t(`list.offline_${rule}`, { n }) : t(`list.offlineIn_${rule}`, { n, locales })
})
</script>

<template>
  <KestrelUiAlert v-if="count > 0" variant="warning">{{ offline }}</KestrelUiAlert>
  <KestrelUiAlert v-if="unknown > 0" variant="info">{{
    t(`list.stateUnknown_${form(unknown)}`, { n: formatCount(unknown, lang) })
  }}</KestrelUiAlert>
</template>
