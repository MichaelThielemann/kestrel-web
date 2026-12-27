<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ locale: string; sources: string[]; defaultSource: string }>()
const emit = defineEmits<{ copy: [source: string] }>()
const { t } = useT()

const selectedSource = ref(props.defaultSource)
watch(
  () => props.defaultSource,
  (v) => {
    selectedSource.value = v
  },
)

const sourceOptions = computed(() => props.sources.map((loc) => ({ label: loc.toUpperCase(), value: loc })))
const sourceId = 'translation-copy-source'
</script>

<template>
  <KestrelUiAlert variant="info" class="translation-copy-banner">
    {{ t('editor.untranslatedNotice', { locale: locale.toUpperCase() }) }}
    <template #actions>
      <div class="translation-copy-banner__actions">
        <label v-if="sources.length > 1" class="translation-copy-banner__source" :for="sourceId">
          <span class="translation-copy-banner__source-label">{{ t('editor.copySource') }}</span>
          <KestrelUiSelect :id="sourceId" v-model="selectedSource" slim :options="sourceOptions" />
        </label>
        <KestrelUiButton type="button" variant="secondary" size="sm" icon="copy" @click="emit('copy', selectedSource)">
          {{ t('editor.copyFrom', { locale: selectedSource.toUpperCase() }) }}
        </KestrelUiButton>
      </div>
    </template>
  </KestrelUiAlert>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .translation-copy-banner {
    &__actions {
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
    }
    &__source {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-6);
    }
    &__source-label {
      color: var(--k-text-secondary);
    }
  }
}
</style>
