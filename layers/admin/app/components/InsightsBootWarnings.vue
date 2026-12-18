<script setup lang="ts">
import type { InsightsBootWarning } from '#kestrel-admin/types/api'
import { contextFields } from '#kestrel-admin/utils/boot-warning-fields'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ warnings: readonly InsightsBootWarning[] }>()
const { t } = useT()

function keyOf(warning: InsightsBootWarning): string {
  return [warning.code, ...contextFields(warning).map((field) => field.value)].join(':')
}
</script>

<template>
  <details v-if="props.warnings.length" class="insights-warnings" open>
    <summary class="insights-warnings__summary">
      <span class="insights-warnings__summary-label">
        <KestrelUiIcon name="triangle-alert" :size="16" />
        {{ t(props.warnings.length === 1 ? 'insights.bootWarnings.title_one' : 'insights.bootWarnings.title_other', { count: props.warnings.length }) }}
      </span>
    </summary>
    <p class="insights-warnings__hint">{{ t('insights.bootWarnings.hint') }}</p>
    <ul class="insights-warnings__list">
      <li v-for="warning in props.warnings" :key="keyOf(warning)" class="insights-warnings__item">
        <span class="insights-badge insights-badge--warning">{{ warning.code }}</span>
        <span class="insights-warnings__message">{{ warning.message }}</span>
        <dl v-if="contextFields(warning).length" class="insights-warnings__fields">
          <template v-for="field in contextFields(warning)" :key="field.key">
            <dt>{{ field.label ? t(field.label) : field.key }}</dt>
            <dd><code>{{ field.value }}</code></dd>
          </template>
        </dl>
      </li>
    </ul>
  </details>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-warnings {
    border: 1px solid var(--k-warning-icon);
    border-radius: var(--k-radius-md);
    padding: var(--k-space-6) var(--k-space-8);

    &__summary {
      cursor: pointer;
      font-weight: var(--k-weight-medium);

      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: var(--k-focus-offset);
      }
    }

    &__summary-label {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-6);
    }

    &__hint {
      margin: var(--k-space-6) 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
    }

    &__item {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--k-space-4);

      .insights-badge {
        margin-inline-start: 0;
      }
    }

    &__message {
      overflow-wrap: anywhere;
    }

    &__fields {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 0 var(--k-space-6);
      margin: 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);

      dt {
        color: var(--k-text-secondary);
      }
      dd {
        margin: 0;
        overflow-wrap: anywhere;
      }
    }
  }
}
</style>
