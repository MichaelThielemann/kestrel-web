<script setup lang="ts">
import { computed } from 'vue'
import type { TranslationRefusal } from '#kestrel-admin/types/api'
import { stackTexts } from '../utils/display-text'
import { publishedBelowRefs, translationRefusalTexts } from '../utils/translation-refusals'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ refusals: TranslationRefusal[]; locale: string }>()

const { t } = useT()
const records = computed(() => publishedBelowRefs(props.refusals))
const { labelOf, docOf } = useReferrerLabels(records)
const text = computed(() =>
  stackTexts(
    translationRefusalTexts(t, props.refusals, props.locale, (ref) => (docOf(ref) === null ? null : labelOf(ref))),
  ),
)
</script>

<template>
  <KestrelUiAlert variant="warning" class="translation-reasons" data-test="translation-reasons">
    <KestrelUiMessageLines :text="text" />
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.translation-reasons {
  overflow-wrap: anywhere;
}
</style>
