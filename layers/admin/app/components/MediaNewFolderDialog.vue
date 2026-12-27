<script setup lang="ts">
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { computed, ref, useId, watch } from 'vue'
import { correctFolder } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { folderNameRefusal } from '../utils/folder-name'
import { joinFolder, suggestFolderName } from '../utils/library'
import { typedFolder } from '../utils/typed-names'
import { useCorrectedInput } from '#kestrel-admin/composables/useCorrectedInput'
import { useFieldFocus } from '#kestrel-admin/composables/useFieldFocus'
import { useLengthLimit } from '#kestrel-admin/composables/useLengthLimit'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{
  open: boolean
  parent?: string
  busy?: boolean
  error?: DisplayText | null
  tone?: 'warning' | null
}>()
const emit = defineEmits<{ create: [name: string, corrected?: string]; 'update:open': [boolean]; 'edit-name': [] }>()

const { t } = useT()
const name = ref('')
const { note, leave, settle, clear } = useCorrectedInput(name, typedFolder)

watch(
  () => props.open,
  (o) => {
    if (o) {
      name.value = ''
      clear()
    }
  },
)
watch(name, () => {
  if (props.error) emit('edit-name')
})

const stored = computed(() => correctFolder(name.value).value)
const refusal = computed(() => folderNameRefusal(t, stored.value))
const suggestion = computed(() => (refusal.value ? suggestFolderName(name.value) : null))
const suggestionId = useId()
const { field, focus } = useFieldFocus()
const {
  counter,
  over,
  error: tooLong,
} = useLengthLimit({
  kind: () => (props.parent ? 'folder' : 'folderInPlace'),
  value: () => joinFolder(props.parent ?? '', stored.value),
})

function onOpenAutoFocus(e: Event) {
  e.preventDefault()
  focus()
}

function applySuggestion() {
  if (!suggestion.value) return
  name.value = suggestion.value
  focus()
}

function onCreate() {
  if (stored.value === '' || props.busy) return
  if (refusal.value || over.value) {
    focus()
    return
  }
  const corrected = settle()
  emit('create', name.value, corrected)
}

useUnsavedInput(() => props.open && stored.value !== '')
</script>

<template>
  <KestrelUiDialog
    :open="open"
    nested
    :title="t('media.newFolder')"
    :locked="busy"
    @update:open="(v) => emit('update:open', v)"
    @open-auto-focus="onOpenAutoFocus"
  >
    <KestrelUiField
      ref="field"
      :label="t('media.folderName')"
      :error="refusal ?? tooLong"
      :note="note"
      :counter="counter"
      :counter-warning="over"
    >
      <template #default="f">
        <KestrelUiTextInput
          v-model="name"
          :placeholder="t('media.folderNamePlaceholder')"
          v-bind="f"
          :aria-describedby="
            [f['aria-describedby'], suggestion ? suggestionId : null].filter(Boolean).join(' ') || undefined
          "
          @keydown.enter="onCreate"
          @change="leave"
        />
      </template>
    </KestrelUiField>
    <div v-if="suggestion" class="folder-suggestion">
      <KestrelUiButton :id="suggestionId" size="sm" wrap data-test="folder-suggestion" @click="applySuggestion">{{
        t('media.folderNameSuggestion', { name: suggestion })
      }}</KestrelUiButton>
    </div>
    <KestrelUiAlert v-if="error" class="folder-alert" :variant="tone ?? 'error'"
      ><KestrelUiMessageLines :text="error"
    /></KestrelUiAlert>
    <template #footer>
      <KestrelUiDialogCancel :disabled="busy" @cancel="emit('update:open', false)" />
      <KestrelUiButton variant="primary" :loading="busy" :disabled="busy || stored === ''" @click="onCreate">{{
        t('common.create')
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style scoped>
.folder-alert,
.folder-suggestion {
  margin-block-start: var(--k-space-6);
}
</style>
