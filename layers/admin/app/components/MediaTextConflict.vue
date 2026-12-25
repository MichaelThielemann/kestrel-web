<script setup lang="ts">
import { computed } from 'vue'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { MediaTextQuestion } from '../composables/useMediaTextSave'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ question: MediaTextQuestion }>()

const { t } = useT()
const { locales } = useContentLocales()
const field = (label: string): SerializedField => ({
  type: 'text', required: false, unique: false,
  label: locales.value.length > 1 ? `${label} (${props.question.locale.toUpperCase()})` : label,
})
const fields = computed(() => ({
  alt: field(t('mediaViewer.alt')),
  title: field(t('mediaViewer.titleLabel')),
  description: field(t('mediaViewer.descriptionLabel')),
}))
</script>

<template>
  <KestrelEditorConflictDialog
    :conflict="question.conflict"
    :fields="fields"
    :values="question.values"
    blocks-field=""
    :file="question.name"
    :busy="false"
    :can-recreate="false"
    :has-revisions="false"
    @resolve="(mine: string[]) => question.answer(mine)"
    @close="question.answer(null)"
  />
</template>
