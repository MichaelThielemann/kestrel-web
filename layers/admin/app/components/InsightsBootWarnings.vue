<script setup lang="ts">
import type { InsightsBootWarning } from '#kestrel-admin/types/api'
import { contextFields } from '#kestrel-admin/utils/boot-warning-fields'
import { useMoreBelow } from '#kestrel-admin/composables/useMoreBelow'
import { useT } from '#kestrel-admin/composables/useT'
import { seesServerDetail } from '../utils/reason-text'

const props = defineProps<{ warnings: readonly InsightsBootWarning[] }>()
const { t } = useT()
const scroll = useTemplateRef<HTMLElement>('scroll')
const more = useMoreBelow(scroll)

const title = computed(() => t(props.warnings.length === 1 ? 'insights.bootWarnings.title_one' : 'insights.bootWarnings.title_other', { count: props.warnings.length }))

function keyOf(warning: InsightsBootWarning): string {
  return [warning.code, ...contextFields(warning).map((field) => field.value), warning.message].join(':')
}
</script>

<template>
  <div v-if="props.warnings.length" class="insights-warnings">
    <KestrelUiDisclosure v-if="seesServerDetail()" plain>
      <template #summary>
        <span class="insights-warnings__summary-label">
          <KestrelUiIcon name="triangle-alert" :size="16" />
          {{ title }}
        </span>
      </template>
      <div ref="scroll" class="insights-warnings__scroll" :data-more="more || undefined" role="region" tabindex="0" :aria-label="title">
        <KestrelUiHeadingHelp :name="title">
          <p class="insights-warnings__hint">{{ t('insights.bootWarnings.hint') }}</p>
          <template #help>{{ t('insights.bootWarnings.help') }}</template>
        </KestrelUiHeadingHelp>
        <ul class="insights-warnings__list">
          <li v-for="warning in props.warnings" :key="keyOf(warning)" class="insights-warnings__item">
            <KestrelUiBadge variant="outline" tone="warning" wrap class="insights-badge">{{ warning.code }}</KestrelUiBadge>
            <span class="insights-warnings__message" lang="en"><KestrelUiBreakableText :text="warning.message" /></span>
            <KestrelUiFixLine v-if="warning.hint" :fix="warning.hint" lang="en" />
            <KestrelUiFactList v-if="contextFields(warning).length">
              <template v-for="field in contextFields(warning)" :key="field.key">
                <dt>{{ field.label ? t(field.label) : field.key }}</dt>
                <dd><KestrelUiCode plain>{{ field.value }}</KestrelUiCode></dd>
              </template>
            </KestrelUiFactList>
          </li>
        </ul>
      </div>
    </KestrelUiDisclosure>
    <KestrelUiNoteLine v-else tone="warning" as="div" class="insights-warnings__referral">
      {{ title }}
      <KestrelUiFixLine :fix="t('reason.details.editor')" />
    </KestrelUiNoteLine>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;
@use '../assets/scss/scroll-fade' as fade;

#{$root} {
  .insights-warnings {
    border: 1px solid var(--k-warning-icon);
    border-radius: var(--k-radius-md);
    padding: var(--k-space-6) var(--k-space-8);

    &__summary-label {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-6);
      color: var(--k-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);

      .ui-icon {
        color: var(--k-warning-icon);
      }
    }

    &__scroll {
      @include mixins.focus-ring;
      @include fade.scroll-fade(var(--k-space-12));
      display: flex;
      flex-direction: column;
      gap: var(--k-space-12);
      max-block-size: 30vh;
      overflow-y: auto;
    }

    &__hint {
      margin: 0;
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
      gap: var(--k-space-12);
    }

    &__item {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--k-space-4);
    }

    &__message {
      overflow-wrap: break-word;
      min-width: 0;
      max-width: 100%;
    }
  }
}
</style>
