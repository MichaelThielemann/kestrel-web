<script setup lang="ts">
import { nextTick, useTemplateRef } from 'vue'
import { FIELD_CONTROLS } from '../../utils/go-to-place'
import { useT } from '#kestrel-admin/composables/useT'
import type { EmptyShows } from '../../utils/field-source'

const props = defineProps<{
  id: string
  name: string
  locale: string
  shows: EmptyShows
  canUnset: boolean
  locked?: boolean
}>()
const emit = defineEmits<{ unset: [] }>()
const { t } = useT()
const root = useTemplateRef<HTMLElement>('root')
const LINES = {
  source: 'translationSource.websiteSource',
  unpublished: 'translationSource.websiteUnpublished',
  nothing: 'translationSource.websiteNothing',
} as const

async function unset() {
  const cell = root.value?.closest('[data-field-key]')
  emit('unset')
  await nextTick()
  const tied = cell?.querySelector<HTMLElement>(`[aria-describedby~="${props.id}"]`)
  const control = tied?.matches(FIELD_CONTROLS) ? tied : (tied ?? cell)?.querySelector<HTMLElement>(FIELD_CONTROLS)
  control?.focus()
}
</script>

<template>
  <div ref="root" class="field-empty-note">
    <KestrelUiNoteLine :id="id" tone="info" size="sm" toned>{{
      t(LINES[shows], { locale: locale.toUpperCase() })
    }}</KestrelUiNoteLine>
    <KestrelUiButton
      v-if="shows === 'nothing' && canUnset"
      size="sm"
      variant="secondary"
      wrap
      :disabled="locked"
      :aria-label="t('translationSource.showSourceNamed', { locale: locale.toUpperCase(), field: name })"
      @click="unset"
      >{{ t('translationSource.showSource', { locale: locale.toUpperCase() }) }}</KestrelUiButton
    >
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} .field-empty-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--k-space-4) var(--k-space-8);
  margin-block-start: var(--k-space-4);
  min-inline-size: 0;
}
</style>
