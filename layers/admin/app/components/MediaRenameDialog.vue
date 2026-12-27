<script setup lang="ts">
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { ref, computed, watch } from 'vue'
import { correctFolder } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { judgeFileName } from '@michaelthielemann/kestrel-media-default/names'
import { folderNameRefusal } from '../utils/folder-name'
import { joinFolder } from '../utils/library'
import { correctTypedFileName } from '../utils/typed-names'
import { useCorrectedInput } from '#kestrel-admin/composables/useCorrectedInput'
import { useFieldFocus } from '#kestrel-admin/composables/useFieldFocus'
import { useLengthLimit } from '#kestrel-admin/composables/useLengthLimit'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{
  open: boolean
  name: string
  kind?: 'file' | 'folder'
  parent?: string
  busy?: boolean
  error?: DisplayText | null
  tone?: 'warning' | null
}>()
const emit = defineEmits<{ rename: [name: string, corrected?: string]; 'update:open': [boolean]; 'edit-name': [] }>()

const draft = ref(props.name)
const isFolder = computed(() => props.kind === 'folder')
const correct = (value: string) => (isFolder.value ? correctFolder(value) : correctTypedFileName(value, props.name))
const { note, leave, settle, clear } = useCorrectedInput(draft, {
  kind: () => (isFolder.value ? 'folder' : 'fileName'),
  stored: () => props.name,
  correct,
})
watch(
  () => props.open,
  (o) => {
    if (o) {
      draft.value = props.name
      clear()
    }
  },
)

const { t } = useT()

const stored = computed(() => (draft.value === props.name ? draft.value : correct(draft.value).value))
const refusal = computed(() => (isFolder.value ? folderNameRefusal(t, stored.value) : null))
const { field, focus } = useFieldFocus()
const inFolder = (name: string) => joinFolder(props.parent ?? '', name)
const {
  counter,
  over,
  error: tooLong,
} = useLengthLimit({
  kind: () => (isFolder.value ? 'folderInPlace' : 'fileName'),
  value: () => (isFolder.value ? inFolder(stored.value) : judgeFileName(draft.value.trim(), props.name).counted),
  held: () => (isFolder.value ? inFolder(props.name) : props.name),
})
const canRename = computed(() => stored.value !== '' && stored.value !== props.name)
watch(draft, () => {
  if (props.error) emit('edit-name')
})
function submit() {
  if (!canRename.value || props.busy) return
  if (refusal.value || over.value) {
    focus()
    return
  }
  const corrected = settle()
  emit('rename', draft.value, corrected)
}

useUnsavedInput(() => props.open && draft.value !== props.name)
</script>

<template>
  <KestrelUiDialog
    :open="open"
    nested
    :title="t('media.rename')"
    :locked="busy"
    @update:open="(v) => emit('update:open', v)"
  >
    <KestrelUiField
      ref="field"
      :label="t('media.newName')"
      :error="refusal ?? tooLong"
      :note="note"
      :counter="counter"
      :counter-warning="over"
    >
      <template #default="f">
        <KestrelUiTextInput v-model="draft" v-bind="f" @keydown.enter="submit" @change="leave" />
      </template>
    </KestrelUiField>
    <KestrelUiAlert v-if="error" class="media-rename__alert" :variant="tone ?? 'error'"
      ><KestrelUiMessageLines :text="error"
    /></KestrelUiAlert>
    <template #footer>
      <KestrelUiDialogCancel :disabled="busy" @cancel="emit('update:open', false)" />
      <KestrelUiButton variant="primary" :loading="busy" :disabled="busy || !canRename" @click="submit">{{
        t('media.rename')
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style scoped>
.media-rename__alert {
  margin-block-start: var(--k-space-6);
}
</style>
