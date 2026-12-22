<script setup lang="ts">
import type { WordOp } from '../utils/revision-word-diff'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ ops: readonly WordOp[] }>()
const { t } = useT()
</script>

<template>
  <p class="history-words">
    <template v-for="(op, index) in ops" :key="index">
      <ins v-if="op.kind === 'added'" class="history-words__added"><span class="history-words__sr">{{ t('revisions.wordAddedStart') }}</span>{{ op.text }}<span class="history-words__sr">{{ t('revisions.wordEnd') }}</span></ins>
      <del v-else-if="op.kind === 'removed'" class="history-words__removed"><span class="history-words__sr">{{ t('revisions.wordRemovedStart') }}</span>{{ op.text }}<span class="history-words__sr">{{ t('revisions.wordEnd') }}</span></del>
      <template v-else>{{ op.text }}</template>
    </template>
  </p>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.history-words {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  color: var(--k-text);
}
.history-words__added,
.history-words__removed {
  border-radius: var(--k-radius-sm);
  padding-inline: 1px;
}
.history-words__added {
  background: var(--k-success-tint);
  color: var(--k-success-text);
  text-decoration: underline;
  text-decoration-thickness: 2px;
  text-underline-offset: 2px;
}
.history-words__removed {
  background: var(--k-danger-tint);
  color: var(--k-danger-text);
  text-decoration: line-through;
  text-decoration-thickness: 2px;
}
.history-words__sr {
  @include mixins.sr-only;
}
</style>
