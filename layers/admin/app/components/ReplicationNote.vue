<script setup lang="ts">
import { replicationNoteKinds } from '../utils/replication-note'
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ note: string; summaryId?: string }>()

const { t } = useT()
const { copy } = useClipboardCopy('replication.noteCopied', 'replication.noteCopyFailed')
const kinds = computed(() => replicationNoteKinds(props.note))
</script>

<template>
  <div class="replication-note">
    <ul :id="summaryId" class="replication-note__summary">
      <li v-for="kind in kinds" :key="kind">{{ t(`replication.noteKind.${kind}`) }}</li>
    </ul>
    <details class="replication-note__details">
      <summary class="replication-note__toggle">
        <KestrelUiIcon name="chevron-right" :size="14" class="replication-note__chevron" />
        {{ t('replication.noteDetails') }}
      </summary>
      <div class="replication-note__raw">
        <code class="replication-note__text">{{ note }}</code>
        <KestrelUiTooltip>
          <KestrelUiButton variant="icon" size="sm" icon="copy" :aria-label="t('replication.noteCopy')" @click="copy(note)" />
          <template #content>{{ t('replication.noteCopy') }}</template>
        </KestrelUiTooltip>
      </div>
    </details>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} .replication-note {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  min-width: 0;
  font-weight: var(--k-weight-regular);
  color: var(--k-text);

  &__summary {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
  }

  &__toggle {
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
    align-self: flex-start;
    list-style: none;

    &::-webkit-details-marker {
      display: none;
    }

    min-block-size: 1.5rem;
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-weight: var(--k-weight-medium);
    cursor: pointer;

    @include mixins.hover {
      color: var(--k-text);
    }
  }

  &__chevron {
    flex: 0 0 auto;
    transition: transform var(--k-duration) var(--k-ease);

    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  }

  &__details[open] .replication-note__chevron {
    transform: rotate(90deg);
  }

  &__raw {
    display: flex;
    align-items: flex-start;
    gap: var(--k-space-6);
    margin-top: var(--k-space-6);
    padding: var(--k-space-6) var(--k-space-8);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-surface);
  }

  &__text {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }
}
</style>
