<script setup lang="ts">
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { isValidFolderName, suggestFolderName } from '../utils/library'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{ open: boolean; busy?: boolean; error?: DisplayText | null; tone?: 'warning' | null }>()
const emit = defineEmits<{ create: [string]; 'update:open': [boolean]; 'edit-name': [] }>()

const { t } = useT()
const name = ref('')

watch(() => props.open, (o) => { if (o) name.value = '' })
watch(name, () => { if (props.error) emit('edit-name') })

const invalid = computed(() => !!name.value.trim() && !isValidFolderName(name.value.trim()))
const suggestion = computed(() => (invalid.value ? suggestFolderName(name.value) : null))
const suggestionId = useId()
const nameInput = ref<{ $el: HTMLElement } | null>(null)
const canCreate = computed(() => !!name.value.trim() && !invalid.value)

function onOpenAutoFocus(e: Event) {
  e.preventDefault()
  nameInput.value?.$el.querySelector('input')?.focus()
}

function applySuggestion() {
  if (!suggestion.value) return
  name.value = suggestion.value
  void nextTick(() => nameInput.value?.$el.querySelector('input')?.focus())
}

function onCreate() {
  if (!canCreate.value || props.busy) return
  emit('create', name.value.trim())
}

useUnsavedInput(() => props.open && name.value.trim() !== '')
</script>

<template>
  <KestrelUiDialog :open="open" nested :title="t('media.newFolder')" :locked="busy" @update:open="(v) => emit('update:open', v)" @open-auto-focus="onOpenAutoFocus">
    <KestrelUiField :label="t('media.folderName')" :error="invalid ? t('media.folderNameInvalid') : null">
      <template #default="f">
        <KestrelUiTextInput
          ref="nameInput"
          v-model="name"
          :placeholder="t('media.folderNamePlaceholder')"
          v-bind="f"
          :aria-describedby="[f['aria-describedby'], suggestion ? suggestionId : null].filter(Boolean).join(' ') || undefined"
          @keydown.enter="onCreate"
        />
      </template>
    </KestrelUiField>
    <div v-if="suggestion" class="folder-suggestion">
      <KestrelUiButton :id="suggestionId" size="sm" wrap data-test="folder-suggestion" @click="applySuggestion">{{ t('media.folderNameSuggestion', { name: suggestion }) }}</KestrelUiButton>
    </div>
    <KestrelUiAlert v-if="error" class="folder-alert" :variant="tone ?? 'error'"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    <template #footer>
      <KestrelUiButton :disabled="busy" @click="emit('update:open', false)">{{ t('common.cancel') }}</KestrelUiButton>
      <KestrelUiButton variant="primary" :loading="busy" :disabled="busy || !canCreate" @click="onCreate">{{ t('common.create') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style scoped>
.folder-alert,
.folder-suggestion {
  margin-block-start: var(--k-space-6);
}
</style>
