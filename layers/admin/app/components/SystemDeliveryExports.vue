<script setup lang="ts">
import type { AdminRobotsPolicy, StaleStatus } from '#kestrel-admin/types/api'
import { codeSegments, exportFormat, exportLines, robotsPolicyLine, type IndexFiles } from '../utils/export-messages'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ exports: StaleStatus['exports'], files: IndexFiles, robotsPolicy?: AdminRobotsPolicy }>()

const { t, lang } = useT()
const format = computed(() => exportFormat(lang.value))
const lines = computed(() => exportLines(t, props.exports, format.value, props.files))
const policy = computed(() => (props.robotsPolicy ? robotsPolicyLine(t, props.robotsPolicy) : null))
</script>

<template>
  <div class="delivery-exports">
    <h3 class="delivery-exports__title">{{ t('delivery.indexExportsTitle') }}</h3>
    <ul class="delivery-exports__list">
      <li v-for="line in lines" :key="line.id" class="delivery-exports__row" :data-tone="line.tone">
        <KestrelUiIcon :name="line.icon" :size="16" />
        <div class="delivery-exports__body">
          <span class="delivery-exports__name">{{ line.name }}</span>
          <span class="delivery-exports__text">{{ line.text }}</span>
          <span v-if="line.error" class="delivery-exports__error">{{ line.error }}</span>
        </div>
      </li>
      <li v-if="policy" class="delivery-exports__row delivery-exports__policy" :data-tone="policy.tone">
        <KestrelUiIcon :name="policy.icon" :size="16" />
        <div class="delivery-exports__body">
          <span class="delivery-exports__name">{{ policy.name }}</span>
          <span class="delivery-exports__text"><template v-for="(part, index) in codeSegments(policy.text)" :key="index"><code v-if="part.code">{{ part.text }}</code><template v-else>{{ part.text }}</template></template></span>
          <span v-if="policy.hint" class="delivery-exports__hint"><template v-for="(part, index) in codeSegments(policy.hint)" :key="index"><code v-if="part.code">{{ part.text }}</code><template v-else>{{ part.text }}</template></template></span>
        </div>
      </li>
    </ul>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .delivery-exports {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);

    &__title {
      font-size: var(--text-sm);
      font-weight: var(--weight-bold);
    }

    &__list {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    &__row {
      display: flex;
      align-items: flex-start;
      gap: var(--space-2);
      font-size: var(--text-sm);

      > svg {
        flex: none;
        margin-top: 0.125rem;
        color: var(--color-text-muted);
      }

      &[data-tone='current'] > svg {
        color: var(--color-success);
      }

      &[data-tone='failed'] > svg {
        color: var(--color-danger);
      }

      &[data-tone='skipped'] > svg,
      &[data-tone='warning'] > svg {
        color: var(--color-warning-text);
      }
    }

    &__body {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    &__name {
      font-family: var(--font-mono, monospace);
      color: var(--color-text);
    }

    &__text {
      color: var(--color-text-muted);
    }

    &__error,
    &__hint {
      color: var(--color-text);
      overflow-wrap: anywhere;
    }

    &__text code,
    &__hint code {
      font-family: var(--font-mono, monospace);
      overflow-wrap: anywhere;
    }
  }
}
</style>
