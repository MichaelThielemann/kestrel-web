<script setup lang="ts">
import { presenceText } from '../utils/presence-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ names: readonly string[]; collection: string }>()

const { t, lang } = useT()
const text = computed(() => presenceText(t, lang.value, props.names, props.collection))
</script>

<template>
  <KestrelUiAlert v-if="text" variant="warning" class="presence-note">{{ text }}.</KestrelUiAlert>
</template>

<style scoped lang="scss">
.presence-note {
  margin-block-end: var(--k-space-8);
}
</style>
