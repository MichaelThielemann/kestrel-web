<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'
import type { ResultPart } from '../utils/bulk-result'
import { isUnworded } from '../utils/display-text'

const USED_ON_LIMIT = 3

defineProps<{ parts: readonly ResultPart[]; subject: string }>()
const { t } = useT()
</script>

<template>
  <ul class="bulk-result-parts">
    <li v-for="part in parts" :key="part.id">
      <KestrelUiNoteLine
        :tone="isUnworded(part.reason) ? 'error' : 'warning'"
        size="sm"
        as="div"
        class="bulk-result-parts__reason"
      >
        <KestrelUiMessageLines :text="part.reason" :subject="subject">
          <template v-if="part.refs?.length" #facts
            ><KestrelReferrerList
              :refs="[...part.refs]"
              :limit="USED_ON_LIMIT"
              :label="part.refsLabel ?? t('media.remove.usedOn')"
          /></template>
        </KestrelUiMessageLines>
      </KestrelUiNoteLine>
    </li>
  </ul>
</template>

<style lang="scss" scoped>
.bulk-result-parts {
  margin: 0;
  padding: 0 0 0 var(--k-space-16);
  list-style: none;
}

.bulk-result-parts__reason {
  margin: var(--k-space-4) 0 0;
}
</style>
