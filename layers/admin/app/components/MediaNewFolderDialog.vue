<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { isValidFolderName, suggestFolderName } from '../utils/library'

const props = defineProps<{ open: boolean; busy?: boolean; error?: string | null }>()
const emit = defineEmits<{ create: [string]; 'update:open': [boolean] }>()

const { t } = useT()
const name = ref('')

watch(() => props.open, (o) => { if (o) name.value = '' })

const invalid = computed(() => !!name.value.trim() && !isValidFolderName(name.value.trim()))
const suggestion = computed(() => (invalid.value ? suggestFolderName(name.value) : null))
const suggestionId = useId()
const nameInput = ref<{ $el: HTMLElement } | null>(null)
const canCreate = computed(() => !!name.value.trim() && !invalid.value)

function applySuggestion() {
  if (!suggestion.value) return
  name.value = suggestion.value
  void nextTick(() => nameInput.value?.$el.querySelector('input')?.focus())
}

function onCreate() {
  if (!canCreate.value || props.busy) return
  emit('create', name.value.trim())
}
</script>

<template>
  <KestrelUiDialog :open="open" nested :title="t('media.newFolder')" @update:open="(v) => emit('update:open', v)">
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
      <KestrelUiButton :id="suggestionId" size="sm" data-test="folder-suggestion" @click="applySuggestion">{{ t('media.folderNameSuggestion', { name: suggestion }) }}</KestrelUiButton>
    </div>
    <KestrelUiAlert v-if="error" variant="error">{{ error }}</KestrelUiAlert>
    <template #footer>
      <KestrelUiButton :disabled="busy" @click="emit('update:open', false)">{{ t('common.cancel') }}</KestrelUiButton>
      <KestrelUiButton variant="primary" :disabled="busy || !canCreate" @click="onCreate">{{ t('common.create') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style scoped>
.folder-suggestion {
  margin-block-start: var(--space-2);
}

.folder-suggestion :deep(.ui-button) {
  max-inline-size: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
  text-align: start;
  block-size: auto;
}
</style>
