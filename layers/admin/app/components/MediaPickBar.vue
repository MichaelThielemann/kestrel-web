<script setup lang="ts">
import { messageOf } from '#kestrel-admin/utils/display-text'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { countMessage } from '../utils/count-message'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  count: number
  blocked: boolean
  busy?: boolean
  confirming: boolean
  refusal: DisplayText
  failed?: boolean
}>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const { t } = useT()
</script>

<template>
  <div class="media-pick-bar">
    <KestrelUiAlert v-if="messageOf(refusal)" :variant="failed ? 'error' : 'warning'"
      ><KestrelUiMessageLines :text="refusal"
    /></KestrelUiAlert>
    <div class="media-pick-bar__actions">
      <KestrelUiSelectionCount class="media-pick-bar__count">{{
        countMessage(t, 'selection.count', count)
      }}</KestrelUiSelectionCount>
      <div class="media-pick-bar__buttons">
        <KestrelUiButton variant="ghost" @click="emit('cancel')">{{ t('common.cancel') }}</KestrelUiButton>
        <KestrelUiButton
          variant="primary"
          :disabled="!count || blocked || busy"
          :loading="confirming"
          @click="emit('confirm')"
          >{{ t('media.useSelected') }}</KestrelUiButton
        >
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-pick-bar {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
  border-top: 1px solid var(--k-border);
  padding-top: var(--k-space-8);
}
.media-pick-bar__actions,
.media-pick-bar__buttons {
  @include mixins.dialog-actions;
}
.media-pick-bar__count {
  flex: 1 1 10rem;
  min-width: 0;
}
.media-pick-bar__buttons {
  flex: none;
}

@media (max-width: 40rem) {
  .media-pick-bar__count {
    flex: none;
  }
}
</style>
