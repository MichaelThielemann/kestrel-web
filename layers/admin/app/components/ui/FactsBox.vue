<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ lines: readonly string[]; details?: readonly string[] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiAlert v-if="lines.length" variant="info" live="off" class="ui-facts">
    <KestrelUiInfoToggle v-if="details?.length" :label="t('list.factsMore')">
      <template #head
        ><p v-for="line in lines" :key="line" class="ui-facts__line">{{ line }}</p></template
      >
      <p v-for="detail in details" :key="detail" class="ui-facts__line">{{ detail }}</p>
    </KestrelUiInfoToggle>
    <template v-else
      ><p v-for="line in lines" :key="line" class="ui-facts__line">{{ line }}</p></template
    >
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.ui-facts :deep(.ui-info-toggle__head) {
  margin-block: calc(-1 * var(--k-space-2));
}

.ui-facts__line {
  margin: 0;

  & + & {
    margin-block-start: var(--k-space-4);
  }
}
</style>
