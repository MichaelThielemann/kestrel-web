<script setup lang="ts">
import { ref } from 'vue'
import type { ProgressRowProgress, ProgressRowStatus, ProgressRowTone } from '../../utils/progress-row'
import { useOverflowing } from '../../composables/useOverflowing'

withDefaults(defineProps<{
  title: string
  meta?: string
  status?: ProgressRowStatus
  progress?: ProgressRowProgress
  message?: string
  tone?: ProgressRowTone
  truncate?: boolean
}>(), { tone: 'default', truncate: false })

const titleEl = ref<HTMLElement | null>(null)
const truncated = useOverflowing(titleEl)
</script>

<template>
  <div class="ui-progress-row" :class="[`ui-progress-row--${tone}`, { 'ui-progress-row--truncate': truncate }]">
    <div class="ui-progress-row__body">
      <span v-if="$slots.leading" class="ui-progress-row__leading"><slot name="leading" /></span>
      <div class="ui-progress-row__main">
        <div class="ui-progress-row__line">
          <KestrelUiTooltip>
            <span ref="titleEl" class="ui-progress-row__title" :tabindex="truncated ? 0 : undefined">{{ title }}</span>
            <template #content>{{ title }}</template>
          </KestrelUiTooltip>
          <span v-if="meta" class="ui-progress-row__meta">{{ meta }}</span>
        </div>
        <KestrelUiProgress
          v-if="progress"
          size="sm"
          :value="progress.value"
          :label="progress.label"
          :value-text="progress.valueText"
          :tone="progress.tone"
        />
        <p v-if="message" class="ui-progress-row__message">{{ message }}</p>
        <div v-if="$slots.details" class="ui-progress-row__details"><slot name="details" /></div>
      </div>
      <span
        v-if="$slots.status || status"
        class="ui-progress-row__status"
        :class="status?.tone ? `ui-progress-row__status--${status.tone}` : undefined"
      >
        <slot name="status">
          <template v-if="status">
            <KestrelUiSpinner v-if="status.busy" class="ui-progress-row__status-icon" />
            <KestrelUiIcon v-else-if="status.icon" :name="status.icon" :size="16" class="ui-progress-row__status-icon" />
            <span>{{ status.text }}</span>
          </template>
        </slot>
      </span>
      <span v-if="$slots.actions" class="ui-progress-row__actions"><slot name="actions" /></span>
    </div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-progress-row {
    container-type: inline-size;
    min-width: 0;
    padding-block: var(--k-space-6);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
  }

  .ui-progress-row__body {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    grid-template-areas: 'leading main status actions';
    align-items: center;
    row-gap: var(--k-space-4);
  }

  .ui-progress-row__leading {
    grid-area: leading;
    margin-inline-end: var(--k-space-8);
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    overflow: hidden;
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-subtle);
    color: var(--k-text-secondary);

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  .ui-progress-row__main {
    grid-area: main;
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    min-width: 0;
  }

  .ui-progress-row__line {
    display: flex;
    align-items: baseline;
    gap: var(--k-space-6);
    min-width: 0;
  }

  .ui-progress-row__title {
    @include mixins.focus-ring;

    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    border-radius: var(--k-radius-sm);
  }

  .ui-progress-row__meta {
    flex: none;
    color: var(--k-text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .ui-progress-row__message {
    margin: 0;
    overflow-wrap: anywhere;
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }

  .ui-progress-row__details {
    min-width: 0;
  }

  .ui-progress-row--muted .ui-progress-row__title {
    color: var(--k-text-secondary);
  }

  .ui-progress-row--danger .ui-progress-row__message {
    color: var(--k-danger-text);
  }

  .ui-progress-row__status {
    grid-area: status;
    margin-inline-start: var(--k-space-8);
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
    color: var(--k-text);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .ui-progress-row__status--muted {
    color: var(--k-text-secondary);
  }

  .ui-progress-row__status--success .ui-progress-row__status-icon {
    color: var(--k-success-text);
  }

  .ui-progress-row__status--warning .ui-progress-row__status-icon {
    color: var(--k-warning-text);
  }

  .ui-progress-row__status--danger {
    color: var(--k-danger-text);
  }

  .ui-progress-row__actions {
    grid-area: actions;
    margin-inline-start: var(--k-space-6);
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
  }

  @container (max-width: 28rem) {
    .ui-progress-row__body {
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-areas:
        'leading main actions'
        'leading status actions';
    }

    .ui-progress-row__line {
      flex-wrap: wrap;
    }

    .ui-progress-row__title {
      max-inline-size: 100%;
    }

    .ui-progress-row__meta {
      flex: 1 1 100%;
      overflow-wrap: anywhere;
    }

    .ui-progress-row__status {
      justify-self: start;
      margin-inline-start: 0;
    }
  }
}
</style>
