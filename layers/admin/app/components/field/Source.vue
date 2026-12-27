<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  name: string
  locale: string
  text: string
  canCopy: boolean
  locked?: boolean
  empty?: boolean
  same?: boolean
}>()
const emit = defineEmits<{ copy: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiDisclosure class="field-source">
    <template #summary>{{ t('translationSource.summary', { locale: locale.toUpperCase() }) }}</template>
    <KestrelUiEmptyText v-if="empty" class="field-source__empty">{{
      t('translationSource.empty', { locale: locale.toUpperCase() })
    }}</KestrelUiEmptyText>
    <template v-else>
      <p
        class="field-source__text"
        :lang="locale"
        tabindex="0"
        role="region"
        :aria-label="t('translationSource.region', { field: name, locale: locale.toUpperCase() })"
      >
        {{ text }}
      </p>
      <KestrelUiDisabledHint
        v-if="canCopy"
        :reason="same ? t('translationSource.same') : undefined"
        class="field-source__copy"
      >
        <KestrelUiButton
          type="button"
          variant="secondary"
          size="sm"
          icon="copy"
          wrap
          :disabled="same || locked"
          @click="emit('copy')"
          >{{ t('translationSource.copy', { field: name.replaceAll('-', '\u2011') }) }}</KestrelUiButton
        >
      </KestrelUiDisabledHint>
    </template>
  </KestrelUiDisclosure>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} .field-source {
  margin-block-start: var(--k-space-4);
  min-inline-size: 0;

  &__copy {
    align-self: flex-start;
  }

  &__text {
    @include mixins.focus-ring;
    margin: 0;
    max-block-size: 16rem;
    overflow-y: auto;
    inline-size: 100%;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
  }
}
</style>
