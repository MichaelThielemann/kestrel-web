<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import { uniquePages } from '../utils/media-removal'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ text: string, refs: ReferenceTo[], folded?: boolean, spoken?: boolean }>()

const PREVIEW = 5
const { t } = useT()
const open = ref(false)
const folds = computed(() => props.folded === true && uniquePages(props.refs).length > PREVIEW)
</script>

<template>
  <div class="delete-reasons__section">
    <p :role="spoken ? 'alert' : undefined">{{ text }}</p>
    <KestrelUiDisclosure v-if="folds" v-model:open="open">
      <template #summary>{{ t('list.deleteShowEntries') }}</template>
      <KestrelReferrerList v-if="open" :refs="refs" />
    </KestrelUiDisclosure>
    <KestrelReferrerList v-else-if="refs.length" :refs="refs" :limit="PREVIEW" />
  </div>
</template>

<style lang="scss" scoped>
.delete-reasons__section {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  margin-block-start: var(--k-space-8);

  &:first-child { margin-block-start: 0; }

  p { margin: 0; }
}
</style>
