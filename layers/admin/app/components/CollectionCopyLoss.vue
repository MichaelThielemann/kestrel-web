<script setup lang="ts">
import { computed } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import { formatCount } from '../utils/count-format'

const props = withDefaults(defineProps<{ count: number; unknown?: number; single?: boolean }>(), {
  unknown: 0,
  single: false,
})
const { t, lang } = useT()

const form = (n: number) => (props.single ? 'single' : pluralRule(lang.value, n))
const unread = computed(() => ({
  message: t(`list.copiesLostUnknown_${form(props.unknown)}`, { n: formatCount(props.unknown, lang.value) }),
  fix: t('list.deleteRefsUnverified.fix'),
}))
</script>

<template>
  <KestrelUiAlert v-if="count > 0 || unknown > 0" variant="warning" live="off" class="copy-loss">
    <p v-if="count > 0">{{ t(`list.copiesLost_${form(count)}`, { n: formatCount(count, lang) }) }}</p>
    <KestrelUiMessageLines v-if="unknown > 0" :text="unread" />
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.copy-loss p {
  margin: 0;
}
</style>
