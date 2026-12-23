<script setup lang="ts">
import type { AdminRobotsPolicy, StaleStatus } from '#kestrel-admin/types/api'
import { codeSegments, exportFormat, exportStatusPill, fileNameSegments, exportLines, robotsPolicyLine, type IndexFiles } from '../utils/export-messages'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ exports: StaleStatus['exports'], files: IndexFiles, robotsPolicy?: AdminRobotsPolicy }>()

const { t, lang } = useT()
const format = computed(() => exportFormat(lang.value))
const lines = computed(() => exportLines(t, props.exports, format.value, props.files))
const pill = computed(() => exportStatusPill(t, lines.value))
const policy = computed(() => (props.robotsPolicy ? robotsPolicyLine(t, props.robotsPolicy) : null))
</script>

<template>
  <KestrelUiPanel :title="t('delivery.indexExportsTitle')">
    <template v-if="pill" #status>
      <KestrelUiBadge :variant="pill.variant">{{ pill.text }}</KestrelUiBadge>
    </template>
    <ul class="delivery-exports__list">
      <li v-for="line in lines" :key="line.id" class="delivery-exports__row" :data-tone="line.tone">
        <KestrelUiIcon :name="line.icon" :size="16" />
        <div class="delivery-exports__body">
          <span class="delivery-exports__name"><template v-for="(part, index) in fileNameSegments(line.name)" :key="index"><code v-if="part.code">{{ part.text }}</code><template v-else>{{ part.text }}</template></template></span>
          <span class="delivery-exports__text">{{ line.text }}</span>
          <span v-if="line.hint" class="delivery-exports__hint">{{ line.hint }}</span>
          <span v-if="line.error" class="delivery-exports__error">{{ line.error }}</span>
        </div>
      </li>
      <li v-if="policy" class="delivery-exports__row delivery-exports__policy" :data-tone="policy.tone">
        <KestrelUiIcon :name="policy.icon" :size="16" />
        <div class="delivery-exports__body">
          <span class="delivery-exports__name"><template v-for="(part, index) in fileNameSegments(policy.name)" :key="index"><code v-if="part.code">{{ part.text }}</code><template v-else>{{ part.text }}</template></template></span>
          <span class="delivery-exports__text"><template v-for="(part, index) in codeSegments(policy.text)" :key="index"><code v-if="part.code">{{ part.text }}</code><template v-else>{{ part.text }}</template></template></span>
          <span v-if="policy.hint" class="delivery-exports__hint"><template v-for="(part, index) in codeSegments(policy.hint)" :key="index"><code v-if="part.code">{{ part.text }}</code><template v-else>{{ part.text }}</template></template></span>
        </div>
      </li>
    </ul>
  </KestrelUiPanel>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .delivery-exports {
    &__list {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    &__row {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-6);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);

      > svg {
        flex: none;
        margin-top: 0.125rem;
        color: var(--k-text-secondary);
      }

      &[data-tone='current'] > svg {
        color: var(--k-success-text);
      }

      &[data-tone='failed'] > svg {
        color: var(--k-danger-text);
      }

      &[data-tone='skipped'] > svg,
      &[data-tone='warning'] > svg {
        color: var(--k-warning-text);
      }
    }

    &__body {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    &__name {
      color: var(--k-text);
    }

    &__text {
      color: var(--k-text-secondary);
    }

    &__error,
    &__hint {
      color: var(--k-text);
      overflow-wrap: anywhere;
    }

    &__name code,
    &__text code,
    &__hint code {
      padding: 0 var(--k-space-2);
      border-radius: var(--k-radius-sm);
      background: var(--k-bg-subtle);
      font-family: var(--k-font-mono);
      overflow-wrap: anywhere;
    }
  }
}
</style>
