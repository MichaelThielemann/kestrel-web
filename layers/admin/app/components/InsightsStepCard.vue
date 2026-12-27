<script setup lang="ts">
import type { InsightsStep } from '#kestrel-admin/types/api'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ step: InsightsStep }>()
const { t } = useT()

const description = computed(() => props.step.description)
const errorEntries = computed(() => Object.entries(description.value.errors ?? {}))
</script>

<template>
  <KestrelUiDisclosure class="insights-step" plain>
    <template #summary>
      <span class="insights-step__summary">
        <KestrelUiCode plain class="insights-step__name"><KestrelInsightsName :name="step.name" /></KestrelUiCode>
        <KestrelUiBadge v-if="step.factory" variant="outline" tone="accent" class="insights-badge">{{
          t('insights.factoryBadge')
        }}</KestrelUiBadge>
        <KestrelInlineCodeText class="insights-step__summary-text" :text="description.summary" />
      </span>
    </template>

    <div class="insights-step__body">
      <div class="insights-step__badges">
        <KestrelUiBadge
          v-if="description.security === 'required'"
          variant="outline"
          tone="warning"
          class="insights-badge"
          >{{ t('insights.securityRequired') }}</KestrelUiBadge
        >
        <KestrelUiBadge v-else-if="description.security === 'optional'" variant="outline" class="insights-badge">{{
          t('insights.securityOptional')
        }}</KestrelUiBadge>
        <KestrelUiBadge v-if="description.multipart" variant="outline" class="insights-badge">{{
          t('insights.multipartBadge')
        }}</KestrelUiBadge>
        <KestrelUiBadge v-if="description.binary" variant="outline" class="insights-badge">{{
          t('insights.binaryBadge')
        }}</KestrelUiBadge>
      </div>

      <div v-if="description.reads.length" class="insights-step__row">
        <span class="insights-step__row-label">{{ t('insights.reads') }}</span>
        <KestrelUiBadge v-for="r in description.reads" :key="r" variant="outline" wrap class="insights-chip">{{
          r
        }}</KestrelUiBadge>
      </div>
      <div v-if="description.writes.length" class="insights-step__row">
        <span class="insights-step__row-label">{{ t('insights.writes') }}</span>
        <KestrelUiBadge v-for="w in description.writes" :key="w" variant="outline" wrap class="insights-chip">{{
          w
        }}</KestrelUiBadge>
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
    </div>
  </KestrelUiDisclosure>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-step {
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-md);
    padding: var(--k-space-6) var(--k-space-8);

    > .ui-disclosure__toggle {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-6);
      color: var(--k-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-regular);

      > .ui-disclosure__chevron {
        margin-block-start: 3px;
      }
    }

    &__summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-6);
      min-inline-size: 0;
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
