<script setup lang="ts">
import { computed, useSlots } from 'vue'
import type { DisplayText } from '../../utils/display-text'
import type { ProgressRowProgress, ProgressRowStatus, ProgressRowTone } from '../../utils/progress-row'

const props = withDefaults(
  defineProps<{
    title: string
    meta?: string
    status?: ProgressRowStatus
    progress?: ProgressRowProgress
    message?: DisplayText
    tone?: ProgressRowTone
    truncate?: boolean
    framed?: boolean
  }>(),
  { tone: 'default', truncate: false, framed: false },
)

const slots = useSlots()
const reasonTone = computed(() => {
  if (props.status || slots.status) return null
  return props.tone === 'warning' ? 'warning' : props.tone === 'danger' ? 'error' : null
})
</script>

<template>
  <div
    class="ui-progress-row"
    :class="[
      `ui-progress-row--${tone}`,
      {
        'ui-progress-row--truncate': truncate,
        'ui-progress-row--framed': framed,
        'ui-progress-row--boxed': $slots.leading || $slots.actions,
      },
    ]"
  >
    <div class="ui-progress-row__body">
      <span v-if="$slots.leading" class="ui-progress-row__leading"><slot name="leading" /></span>
      <div class="ui-progress-row__main">
        <div class="ui-progress-row__line">
          <KestrelUiClipped class="ui-progress-row__title" :text="title"
            ><slot name="title">{{ title }}</slot></KestrelUiClipped
          >
          <span v-if="meta" class="ui-progress-row__meta">{{ meta }}</span>
        </div>
        <KestrelUiProgress
          v-if="progress && !framed"
          size="sm"
          :value="progress.value"
          :label="progress.label"
          :value-text="progress.valueText"
          :tone="progress.tone"
        />
      </div>
      <KestrelUiProgress
        v-if="progress && framed"
        class="ui-progress-row__bar"
        size="sm"
        :value="progress.value"
        :label="progress.label"
        :value-text="progress.valueText"
        :tone="progress.tone"
      />
      <span
        v-if="$slots.status || status"
        class="ui-progress-row__status"
        :class="status?.tone ? `ui-progress-row__status--${status.tone}` : undefined"
      >
        <slot name="status">
          <template v-if="status">
            <KestrelUiMark v-if="status.busy" :size="16" busy class="ui-progress-row__status-icon" />
            <KestrelUiIcon
              v-else-if="status.icon"
              :name="status.icon"
              :size="16"
              class="ui-progress-row__status-icon"
            />
            <span>{{ status.text }}</span>
          </template>
        </slot>
      </span>
      <div v-if="message || $slots.details" class="ui-progress-row__below">
        <KestrelUiNoteLine
          v-if="message && reasonTone"
          :tone="reasonTone"
          size="sm"
          as="div"
          class="ui-progress-row__message"
          ><KestrelUiMessageLines :text="message" :copy-id="!$slots.actions" :subject="title"
            ><template v-if="$slots.facts" #facts><slot name="facts" /></template></KestrelUiMessageLines
        ></KestrelUiNoteLine>
        <div v-else-if="message" class="ui-progress-row__message">
          <KestrelUiMessageLines :text="message" :copy-id="!$slots.actions" :subject="title"
            ><template v-if="$slots.facts" #facts><slot name="facts" /></template
          ></KestrelUiMessageLines>
        </div>
        <div v-if="$slots.details" class="ui-progress-row__details"><slot name="details" /></div>
      </div>
      <span v-if="$slots.actions" class="ui-progress-row__actions"><slot name="actions" /></span>
    </div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/media-row';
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

  .ui-progress-row--boxed {
    --_box: 2rem;
  }

  .ui-progress-row__body {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    grid-template-areas: 'leading main status actions';
    align-items: start;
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

  .ui-progress-row__main,
  .ui-progress-row__below {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    min-width: 0;
  }

  .ui-progress-row__main {
    grid-area: main;
  }

  .ui-progress-row__below {
    grid-column: main-start / actions-end;
  }

  .ui-progress-row__line {
    display: flex;
    align-items: baseline;
    gap: var(--k-space-6);
    min-width: 0;
    padding-block: calc((var(--_box, var(--k-leading-md)) - var(--k-leading-md)) / 2);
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
    margin-inline-start: auto;
    color: var(--k-text-secondary);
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

  .ui-progress-row__status {
    grid-area: status;
    margin-inline-start: var(--k-space-8);
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
    min-block-size: var(--_box, 0);
    color: var(--k-text);
    white-space: nowrap;
  }

  .ui-progress-row__status--muted {
    color: var(--k-text-secondary);
  }

  .ui-progress-row__status .ui-mark.ui-progress-row__status-icon {
    color: var(--k-accent);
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
    min-block-size: 2rem;
  }

  .ui-progress-row--framed {
    @include media-row.box;

    .ui-progress-row__body {
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-areas:
        'leading main actions'
        'bar bar bar'
        'status status status'
        'below below below';
      align-items: center;
    }

    .ui-progress-row__leading {
      @include media-row.thumb;
    }

    .ui-progress-row__line {
      flex-direction: column;
      align-items: stretch;
      gap: 0;
      padding-block: 0;
    }

    .ui-progress-row__title {
      @include media-row.name;
    }

    .ui-progress-row__meta {
      @include media-row.meta;
      margin-inline-start: 0;
    }

    .ui-progress-row__actions {
      grid-area: actions;
      gap: var(--k-space-2);
      min-block-size: 0;
    }

    .ui-progress-row__bar {
      grid-area: bar;
    }

    .ui-progress-row__status {
      grid-area: status;
      justify-self: start;
      margin-inline-start: 0;
      min-block-size: 0;
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    .ui-progress-row__below {
      grid-area: below;
    }
  }

  @container (max-width: 28rem) {
    .ui-progress-row__body {
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-areas: 'leading main actions';
    }

    .ui-progress-row__line {
      flex-wrap: wrap;
      row-gap: var(--k-space-2);
    }

    .ui-progress-row__title {
      max-inline-size: 100%;
    }

    .ui-progress-row__meta {
      flex: 0 1 auto;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .ui-progress-row__status {
      grid-area: auto;
      grid-column: main-start / main-end;
      justify-self: start;
      margin-inline-start: 0;
      min-block-size: 0;
    }
  }
}
</style>
