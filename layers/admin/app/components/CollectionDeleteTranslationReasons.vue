<script setup lang="ts">
import { computed } from 'vue'
import type { TranslationRefusal } from '#kestrel-admin/types/api'
import { publishedBelowRefs, translationRefusalTexts } from '../utils/translation-refusals'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ refusals: TranslationRefusal[]; locale: string }>()

const { t } = useT()
const records = computed(() => publishedBelowRefs(props.refusals))
const { labelOf, docOf } = useReferrerLabels(records)
const texts = computed(() => translationRefusalTexts(t, props.refusals, props.locale, (ref) => (docOf(ref) === null ? null : labelOf(ref))))
</script>

<template>
  <KestrelUiAlert variant="warning" class="translation-reasons" data-test="translation-reasons">
    <p v-for="text in texts" :key="text">{{ text }}</p>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.translation-reasons {
  p { margin: 0; overflow-wrap: anywhere; }
  p + p { margin-block-start: var(--k-space-6); }
}
</style>
