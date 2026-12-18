<script setup lang="ts">
import { presenceText } from '../utils/presence-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ names: readonly string[]; collection: string }>()

const { t, lang } = useT()
const text = computed(() => presenceText(t, lang.value, props.names, props.collection))
</script>

<template>
  <KestrelUiLiveStatus :message="text" />
  <span v-if="text" class="presence-status" :title="text">
    <KestrelUiIcon name="users" :size="14" class="presence-status__icon" />
    <span class="presence-status__text">{{ text }}</span>
  </span>
</template>

<style scoped lang="scss">
.presence-status {
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-6);
  min-width: 0;
  max-width: 32ch;
  padding: 0 var(--k-space-4);
  color: var(--k-text);

  &__icon {
    flex: none;
    color: var(--k-text-secondary);
  }

  &__text {
    overflow: hidden;
    font-size: var(--k-text-sm);
    font-weight: var(--k-weight-medium);
    line-height: var(--k-leading-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
