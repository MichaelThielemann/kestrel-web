<script setup lang="ts">
import { computed } from 'vue'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { MediaTextQuestion } from '../composables/useMediaTextSave'
import { mediaTextLabels } from '../utils/media-meta'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ question: MediaTextQuestion }>()

const { t } = useT()
const { locales } = useContentLocales()
const field = (label: string): SerializedField => ({ type: 'text', required: false, unique: false, label })
const fields = computed(() => {
  const labels = mediaTextLabels(t, locales.value.length > 1 ? props.question.locale : undefined)
  return { alt: field(labels.alt), title: field(labels.title), description: field(labels.description) }
})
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
