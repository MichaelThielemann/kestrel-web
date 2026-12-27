<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { TrashListRow } from '../utils/collection-trash'
import { formatCount } from '../utils/count-format'
import { uniquePages } from '../utils/media-removal'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{
  text: DisplayText
  refs: ReferenceTo[]
  folded?: boolean
  spoken?: boolean
  more?: string
  used?: readonly TrashListRow[]
}>()

const PREVIEW = 5
const ROWS = 20
const { t, lang } = useT()
const open = ref(false)
const folds = computed(() => props.folded === true && uniquePages(props.refs).length > PREVIEW)
</script>

<template>
  <div class="delete-reasons__section">
    <KestrelUiMessageLines :text="text" :alert="spoken">
      <template v-if="refs.length || more || used?.length" #facts>
        <div
          v-if="used?.length"
          class="delete-reasons__used"
          :class="{ 'delete-reasons__used--many': used.length > PREVIEW }"
        >
          <KestrelCollectionTrashRows :rows="used.slice(0, ROWS)" />
          <p v-if="used.length > ROWS" class="delete-reasons__hidden">
            {{ t('list.publishMore', { n: formatCount(used.length - ROWS, lang) }) }}
          </p>
        </div>
        <KestrelUiDisclosure v-if="folds" v-model:open="open">
          <template #summary>{{ t('list.deleteShowEntries') }}</template>
          <KestrelReferrerList v-if="open" :refs="refs" />
        </KestrelUiDisclosure>
        <KestrelReferrerList v-else-if="refs.length" :refs="refs" :limit="PREVIEW" />
        <p v-if="more" class="delete-reasons__hidden">{{ more }}</p>
      </template>
    </KestrelUiMessageLines>
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.delete-reasons__used--many {
  @include mixins.result-list;
}

.delete-reasons__section {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  margin-block-start: var(--k-space-8);

  &:first-child {
    margin-block-start: 0;
  }
}

.delete-reasons__hidden {
  margin: 0;
}
</style>
