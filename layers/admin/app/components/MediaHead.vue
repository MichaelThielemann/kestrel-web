<script setup lang="ts">
import { computed, ref } from 'vue'
import { mediaAcceptPatterns, type MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { countMessage } from '../utils/media-removal'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  title: string
  canUpload: boolean
  canCreateFolder: boolean
  disabled?: boolean
  quiet?: boolean
  accept?: MediaAccept
  trashCount?: number | null
  trashTo?: string
  total?: number | null
}>()
const emit = defineEmits<{ upload: [File[]]; 'new-folder': [] }>()

const { t } = useT()
const fileAccept = computed(() => mediaAcceptPatterns(props.accept)?.join(',') ?? undefined)
const fileInput = ref<{ open: () => void } | null>(null)
</script>

<template>
  <KestrelAdminBar class="media-head">
    <template #title>
      <h1 class="admin-bar__title">{{ title }}</h1>
    </template>
    <template v-if="total != null" #context>{{ countMessage(t, 'media.head.total', total) }}</template>
    <KestrelUiButton v-if="trashCount != null && trashTo" variant="ghost" icon="trash" :to="trashTo" data-test="media-trash-entry">
      <span class="media-head__label">{{ t('media.trash.entry', { n: trashCount }) }}</span>
    </KestrelUiButton>
    <KestrelUiButton v-if="canCreateFolder" icon="folder-plus" :disabled="disabled" data-test="media-new-folder" @click="emit('new-folder')">
      <span class="media-head__label">{{ t('mediaToolbar.newFolder') }}</span>
    </KestrelUiButton>
    <template v-if="canUpload">
      <KestrelUiFileInput ref="fileInput" multiple :accept="fileAccept" @select="(files) => emit('upload', files)" />
      <KestrelUiButton :variant="quiet ? 'secondary' : 'primary'" icon="upload" :disabled="disabled" data-test="media-upload" @click="fileInput?.open()">
        <span class="media-head__label">{{ t('mediaToolbar.upload') }}</span>
      </KestrelUiButton>
    </template>
  </KestrelAdminBar>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

@media (max-width: 40rem) {
  .media-head__label { @include mixins.sr-only; }
}
</style>
