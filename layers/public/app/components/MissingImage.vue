<script setup lang="ts">
import { useSiteTexts } from '../composables/useSiteTexts'
import { useSiteLocale } from '../composables/useSite'
import { MISSING_IMAGE_LANG } from '../utils/missing-image'
import { siteTextLang } from '../utils/site-texts'

const props = defineProps<{ width?: number; height?: number }>()

const pageLocale = useSiteLocale()
const { resolve } = useSiteTexts(inject(MISSING_IMAGE_LANG, pageLocale))
const text = computed(() => resolve('previewMissingImage'))
const box = computed(() =>
  props.width && props.height
    ? { '--kestrel-missing-width': `${props.width}px`, '--kestrel-missing-ratio': `${props.width} / ${props.height}` }
    : undefined,
)
</script>

<template>
  <span
    class="kestrel-missing-image"
    :class="{ 'kestrel-missing-image--sized': box }"
    :style="box"
    :lang="siteTextLang(text, pageLocale)"
    >{{ text.text }}</span
  >
</template>

<style lang="scss">
:where(.kestrel-missing-image) {
  display: flex;
  box-sizing: border-box;
  align-items: center;
  justify-content: center;
  inline-size: 100%;
  max-inline-size: 100%;
  min-block-size: 8rem;
  padding: var(--space-1);
  border: 1px dashed var(--color-text-muted);
  background: var(--color-surface-2);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  text-align: center;
}

:where(.kestrel-missing-image--sized) {
  inline-size: var(--kestrel-missing-width);
  min-block-size: auto;
  aspect-ratio: var(--kestrel-missing-ratio);
}
</style>
