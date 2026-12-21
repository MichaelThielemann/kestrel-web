<script setup lang="ts">
import { templateParts } from '../utils/template-parts'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ textKey: string, names: Record<string, string> }>()

const { t } = useT()
const parts = computed(() => templateParts(t(props.textKey, Object.fromEntries(Object.keys(props.names).map((name) => [name, `{${name}}`])))))
</script>

<template>
  <p><template v-for="(part, i) in parts" :key="i"><code v-if="'slot' in part" class="events-named"><KestrelInsightsName :name="names[part.slot] ?? ''" /></code><template v-else>{{ part.text }}</template></template></p>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .events-named {
    font-family: var(--k-font-mono);
    font-size: 0.9em;
  }
}
</style>
