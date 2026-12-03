<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { isValidFolderName } from '../utils/library'

const props = defineProps<{ open: boolean; name: string; kind?: 'file' | 'folder'; busy?: boolean; error?: string | null }>()
const emit = defineEmits<{ rename: [string]; 'update:open': [boolean] }>()

const draft = ref(props.name)
watch(() => props.open, (o) => { if (o) draft.value = props.name })

const { t } = useT()

const invalid = computed(() => props.kind === 'folder' && !!draft.value.trim() && !isValidFolderName(draft.value.trim()))
const canRename = computed(() => {
  const v = draft.value.trim()
  return !!v && v !== props.name && !invalid.value
})
const nameTaken = computed(() => props.error === t('media.fileConflict') || props.error === t('media.folderConflict'))
function submit() { if (canRename.value && !props.busy) emit('rename', draft.value.trim()) }
</script>

<template>
  <KestrelUiDialog :open="open" nested :title="t('media.rename')" @update:open="(v) => emit('update:open', v)">
    <KestrelUiField :label="t('media.newName')" :error="invalid ? t('media.folderNameInvalid') : null">
      <template #default="f">
        <KestrelUiTextInput v-model="draft" v-bind="f" @keydown.enter="submit" />
      </template>
    </KestrelUiField>
    <KestrelUiAlert v-if="error" :variant="nameTaken ? 'warning' : 'error'">{{ error }}</KestrelUiAlert>
    <template #footer>
      <KestrelUiButton :disabled="busy" @click="emit('update:open', false)">{{ t('common.cancel') }}</KestrelUiButton>
      <KestrelUiButton variant="primary" :disabled="busy || !canRename" @click="submit">{{ t('media.rename') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>
