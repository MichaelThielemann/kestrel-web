<script setup lang="ts">
import type { InsightsStep } from '#kestrel-admin/types/api'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ step: InsightsStep }>()
const { t } = useT()

const description = computed(() => props.step.description)
const errorEntries = computed(() => Object.entries(description.value?.errors ?? {}))
</script>

<template>
  <details class="insights-step">
    <summary class="insights-step__summary">
      <code class="insights-step__name"><KestrelInsightsName :name="step.name" /></code>
      <span v-if="step.factory" class="insights-badge insights-badge--info">{{ t('insights.factoryBadge') }}</span>
      <KestrelInlineCodeText v-if="description" class="insights-step__summary-text" :text="description.summary" />
    </summary>

    <div class="insights-step__body">
      <p v-if="description === null" class="insights-step__muted">{{ t('insights.descriptionDependsOnArgument') }}</p>

      <template v-else>
        <div class="insights-step__badges">
          <span v-if="description.security === 'required'" class="insights-badge insights-badge--warning">{{ t('insights.securityRequired') }}</span>
          <span v-else-if="description.security === 'optional'" class="insights-badge">{{ t('insights.securityOptional') }}</span>
          <span v-if="description.multipart" class="insights-badge">{{ t('insights.multipartBadge') }}</span>
          <span v-if="description.binary" class="insights-badge">{{ t('insights.binaryBadge') }}</span>
        </div>

        <div v-if="description.reads.length" class="insights-step__row">
          <span class="insights-step__row-label">{{ t('insights.reads') }}</span>
          <span v-for="r in description.reads" :key="r" class="insights-chip" :title="r">{{ r }}</span>
        </div>
        <div v-if="description.writes.length" class="insights-step__row">
          <span class="insights-step__row-label">{{ t('insights.writes') }}</span>
          <span v-for="w in description.writes" :key="w" class="insights-chip" :title="w">{{ w }}</span>
        </div>

        <div v-if="description.input" class="insights-step__section">
          <h4 class="insights-step__section-title">{{ t('insights.input') }}</h4>
          <KestrelInsightsSchema :schema="description.input" />
        </div>
        <div v-if="description.query" class="insights-step__section">
          <h4 class="insights-step__section-title">{{ t('insights.query') }}</h4>
          <KestrelInsightsSchema :schema="{ type: 'object', properties: description.query }" />
        </div>
        <div v-if="description.output" class="insights-step__section">
          <h4 class="insights-step__section-title">{{ t('insights.output') }}</h4>
          <KestrelInsightsSchema :schema="description.output" />
        </div>
        <div v-if="description.extendsOutput" class="insights-step__section">
          <h4 class="insights-step__section-title">{{ t('insights.extendsOutput') }}</h4>
          <KestrelInsightsSchema :schema="description.extendsOutput" />
        </div>
        <div v-if="description.extendsItems" class="insights-step__section">
          <h4 class="insights-step__section-title">{{ t('insights.extendsItems') }}</h4>
          <KestrelInsightsSchema :schema="description.extendsItems" />
        </div>

        <div class="insights-step__section">
          <h4 class="insights-step__section-title">{{ t('insights.colErrorMessage') }}</h4>
          <p v-if="errorEntries.length === 0" class="insights-step__muted">{{ t('insights.noErrors') }}</p>
          <KestrelUiTable v-else class="insights-table" stack :sticky="false" plain>
            <template #head>
              <th scope="col">{{ t('insights.colStatus') }}</th>
              <th scope="col">{{ t('insights.colErrorMessage') }}</th>
            </template>
            <template #body>
              <tr v-for="[status, message] in errorEntries" :key="status">
                <td>{{ status }}</td>
                <td><KestrelInlineCodeText :text="message" /></td>
              </tr>
            </template>
          </KestrelUiTable>
        </div>
      </template>
    </div>
  </details>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-step {
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-md);
    padding: var(--k-space-6) var(--k-space-8);

    &__summary {
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
      flex-wrap: wrap;

      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: var(--k-focus-offset);
      }
    }

    &__name {
      font-weight: var(--k-weight-medium);
    }

    &__summary-text {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__body {
      margin-top: var(--k-space-8);
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
    }

    &__muted {
      color: var(--k-text-secondary);
      font-style: italic;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__badges {
      display: flex;
      gap: var(--k-space-4);
      flex-wrap: wrap;
    }

    &__row {
      display: flex;
      align-items: center;
      gap: var(--k-space-4);
      flex-wrap: wrap;
    }
    &__row-label {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      margin-inline-end: var(--k-space-4);
    }

    &__section-title {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      margin: 0 0 var(--k-space-4);
    }
  }
}
</style>
