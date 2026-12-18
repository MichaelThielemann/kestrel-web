<script setup lang="ts">
import { computed } from 'vue'
import { countMessage } from '../utils/media-removal'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ count: number | null; compact?: boolean }>()
const { t } = useT()
const full = computed(() => (props.count === null ? '' : props.count === 0 ? t('media.usage.none') : countMessage(t, 'media.usage.count', props.count)))
const short = computed(() => (props.count === null ? '' : props.count === 0 ? t('media.usage.none') : countMessage(t, 'media.usage.short', props.count)))
</script>

<template>
  <span v-if="count !== null" class="media-usage-mark" :class="{ 'media-usage-mark--unused': count === 0 }" data-test="media-usage">
    <KestrelUiIcon v-if="count > 0" name="link" :size="14" class="media-usage-mark__icon" aria-hidden="true" />
    <template v-if="compact">
      <span class="media-usage-mark__short" aria-hidden="true">{{ short }}</span>
      <span class="media-usage-mark__count" aria-hidden="true">{{ count }}</span>
      <span class="media-usage-mark__full">{{ full }}</span>
    </template>
    <span v-else class="media-usage-mark__text"><span aria-hidden="true">{{ short }}</span><span class="media-usage-mark__full">{{ full }}</span></span>
  </span>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-usage-mark {
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-4);
  min-inline-size: 0;
  max-inline-size: 100%;
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-secondary);
  white-space: nowrap;
}
.media-usage-mark--unused { color: var(--k-text-muted); font-style: italic; }
.media-usage-mark__icon { flex: none; color: var(--k-accent); }
.media-usage-mark__text { min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; }
.media-usage-mark__full { @include mixins.sr-only; }
.media-usage-mark__count { display: none; font-variant-numeric: tabular-nums; }
@media (max-width: 40rem) {
  .media-usage-mark__short { display: none; }
  .media-usage-mark__count { display: inline; }
}
</style>
