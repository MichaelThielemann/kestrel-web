<script setup lang="ts">
import { templateParts } from '../utils/template-parts'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ textKey: string; names: Record<string, string> }>()

const { t } = useT()
const parts = computed(() =>
  templateParts(t(props.textKey, Object.fromEntries(Object.keys(props.names).map((name) => [name, `{${name}}`])))),
)
</script>

<template>
  <p>
    <template v-for="(part, i) in parts" :key="i"
      ><KestrelUiCode v-if="'slot' in part" class="events-named"
        ><KestrelInsightsName :name="names[part.slot] ?? ''" /></KestrelUiCode
      ><template v-else>{{ part.text }}</template></template
    >
  </p>
</template>
