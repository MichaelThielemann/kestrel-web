<script setup lang="ts">
import { computed, inject, onUnmounted, watch } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { pictureJudgeKey } from '../utils/picture-size'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ item: MediaItem; noteId?: string }>()
const { t } = useT()
const judge = inject(pictureJudgeKey, null)
const stop = watch(
  () => props.item,
  (item) => judge?.see([item]),
  { immediate: true },
)
onUnmounted(stop)
const note = computed(() => judge?.note(props.item))
</script>

<template>
  <KestrelUiTooltip v-if="note" touch>
    <span class="media-too-small" data-test="media-too-small">
      <KestrelUiBadge variant="warning">{{ t('mediaSize.badge') }}</KestrelUiBadge>
      <span :id="noteId" class="media-too-small__note" aria-hidden="true">{{ note }}</span>
    </span>
    <template #content>{{ note }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-too-small {
  display: inline-flex;
  align-self: flex-start;
  max-inline-size: 100%;
}
.media-too-small__note {
  @include mixins.sr-only;
}
</style>
