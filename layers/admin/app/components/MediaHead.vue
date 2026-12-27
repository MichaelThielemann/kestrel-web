<script setup lang="ts">
import { computed, ref } from 'vue'
import { mediaAcceptPatterns, type MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { countMessage } from '../utils/count-message'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  title: string
  canUpload: boolean
  canCreateFolder: boolean
  disabled?: boolean
  accept?: MediaAccept
  trashCount?: number | null
  trashTo?: string
  total?: number | null
}>()
const emit = defineEmits<{ upload: [File[]]; 'new-folder': [] }>()

const { t } = useT()
const fileAccept = computed(() => mediaAcceptPatterns(props.accept)?.join(',') ?? undefined)
const fileInput = ref<{ open: () => void } | null>(null)

function actionsInOrder(primaryFirst: boolean) {
  return primaryFirst ? (['upload', 'folder', 'trash'] as const) : (['trash', 'folder', 'upload'] as const)
}
</script>

<template>
  <KestrelAdminBar class="media-head">
    <template #title>
      <h1 class="admin-bar__title">{{ title }}</h1>
    </template>
    <template v-if="total != null" #context>{{ countMessage(t, 'media.head.total', total) }}</template>
    <template #default="{ primaryFirst }">
      <KestrelUiFileInput
        v-if="canUpload"
        ref="fileInput"
        multiple
        :accept="fileAccept"
        @select="(files) => emit('upload', files)"
      />
      <template v-for="action in actionsInOrder(primaryFirst)" :key="action">
        <template v-if="action === 'trash'">
          <KestrelUiButton
            v-if="trashTo && (trashCount != null || disabled)"
            variant="ghost"
            icon="trash"
            :to="trashTo"
            :disabled="disabled"
            data-test="media-trash-entry"
          >
            <span class="ui-button__hideable media-head__label">{{
              trashCount == null ? t('media.trash.title') : t('media.trash.entry', { n: trashCount })
            }}</span>
          </KestrelUiButton>
        </template>
        <template v-else-if="action === 'folder'">
          <KestrelUiButton
            v-if="canCreateFolder"
            icon="folder-plus"
            :disabled="disabled"
            data-test="media-new-folder"
            @click="emit('new-folder')"
          >
            <span class="ui-button__hideable media-head__label">{{ t('mediaToolbar.newFolder') }}</span>
          </KestrelUiButton>
        </template>
        <KestrelUiButton
          v-else-if="canUpload"
          variant="primary"
          icon="upload"
          :disabled="disabled"
          data-test="media-upload"
          @click="fileInput?.open()"
        >
          <span class="ui-button__hideable media-head__label">{{ t('mediaToolbar.upload') }}</span>
        </KestrelUiButton>
      </template>
    </template>
  </KestrelAdminBar>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

@media (max-width: 40rem) {
  .media-head__label {
    @include mixins.sr-only;
  }
}
</style>
