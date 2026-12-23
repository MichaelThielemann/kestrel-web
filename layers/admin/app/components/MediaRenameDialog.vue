<script setup lang="ts">
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { ref, computed, watch } from 'vue'
import { isValidFolderName } from '../utils/library'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{ open: boolean; name: string; kind?: 'file' | 'folder'; busy?: boolean; error?: DisplayText | null; tone?: 'warning' | null }>()
const emit = defineEmits<{ rename: [string]; 'update:open': [boolean]; 'edit-name': [] }>()

const draft = ref(props.name)
watch(() => props.open, (o) => { if (o) draft.value = props.name })

const { t } = useT()

const invalid = computed(() => props.kind === 'folder' && !!draft.value.trim() && !isValidFolderName(draft.value.trim()))
const canRename = computed(() => {
  const v = draft.value.trim()
  return !!v && v !== props.name && !invalid.value
})
watch(draft, () => { if (props.error) emit('edit-name') })
function submit() { if (canRename.value && !props.busy) emit('rename', draft.value.trim()) }

useUnsavedInput(() => props.open && draft.value !== props.name)
</script>

<template>
  <KestrelUiDialog :open="open" nested :title="t('media.rename')" :locked="busy" @update:open="(v) => emit('update:open', v)">
    <KestrelUiField :label="t('media.newName')" :error="invalid ? t('media.folderNameInvalid') : null">
      <template #default="f">
        <KestrelUiTextInput v-model="draft" v-bind="f" @keydown.enter="submit" />
      </template>
    </KestrelUiField>
    <KestrelUiAlert v-if="error" class="media-rename__alert" :variant="tone ?? 'error'"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    <template #footer>
      <KestrelUiButton :disabled="busy" @click="emit('update:open', false)">{{ t('common.cancel') }}</KestrelUiButton>
      <KestrelUiButton variant="primary" :loading="busy" :disabled="busy || !canRename" @click="submit">{{ t('media.rename') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style scoped>
.media-rename__alert {
  margin-block-start: var(--k-space-6);
}
</style>
