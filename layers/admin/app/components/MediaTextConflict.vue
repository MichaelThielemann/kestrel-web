<script setup lang="ts">
import { computed } from 'vue'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { MediaTextQuestion } from '../composables/useMediaTextSave'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ question: MediaTextQuestion }>()

const { t } = useT()
const field = (label: string): SerializedField => ({ type: 'text', required: false, unique: false, label })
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
    subject="file"
    :busy="false"
    :can-recreate="false"
    :has-revisions="false"
    @resolve="(mine: string[]) => question.answer(mine)"
    @close="question.answer(null)"
  />
</template>
