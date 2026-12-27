<script setup lang="ts">
import { computed } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import { formatCount } from '../utils/count-format'

const props = defineProps<{
  entries: readonly { id: string; name: string; to?: string }[]
  action: string
}>()
const { t, lang } = useT()

const SHOWN = 5
const NAMED = 20
const items = computed(() =>
  props.entries
    .slice(0, NAMED)
    .map(({ id, name, to }) => ({ key: id, label: name, ...(to === undefined ? {} : { to }) })),
)
const text = computed(() => {
  const n = props.entries.length
  const form = pluralRule(lang.value, n)
  return {
    message: t(`list.leftOut_${form}`, { n: formatCount(n, lang.value) }),
    fix: t(`list.leftOut.fix_${form}`, { action: props.action }),
  }
})
</script>

<template>
  <KestrelUiAlert v-if="entries.length" variant="warning" live="off">
    <KestrelUiMessageLines :text="text" />
    <KestrelUiReferenceList
      class="left-out__entries"
      :items="items"
      :limit="SHOWN"
      :extra="entries.length - items.length"
    />
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.left-out__entries {
  margin-block-start: var(--k-space-6);
}
</style>
