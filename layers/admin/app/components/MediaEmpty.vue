<script setup lang="ts">
import { computed, ref } from 'vue'
import { mediaAcceptPatterns, type MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ canUpload: boolean; canCreateFolder: boolean; accept?: MediaAccept }>()
const emit = defineEmits<{ upload: [File[]]; 'new-folder': [] }>()

const { t } = useT()
const fileAccept = computed(() => mediaAcceptPatterns(props.accept)?.join(',') ?? undefined)
const fileInput = ref<{ open: () => void } | null>(null)
</script>

<template>
  <KestrelUiEmptyState
    illustration
    class="media-empty"
    data-test="media-empty"
    :title="t('media.empty.title')"
    :description="t(canUpload ? 'media.empty.desc' : 'media.empty.descReadonly')"
  >
    <template v-if="canUpload || canCreateFolder" #action>
      <template v-if="canUpload">
        <KestrelUiFileInput ref="fileInput" multiple :accept="fileAccept" @select="(files) => emit('upload', files)" />
        <KestrelUiButton icon="upload" data-test="media-empty-upload" @click="fileInput?.open()">{{
          t('mediaToolbar.upload')
        }}</KestrelUiButton>
      </template>
      <KestrelUiButton
        v-if="canCreateFolder"
        icon="folder-plus"
        data-test="media-empty-new-folder"
        @click="emit('new-folder')"
        >{{ t('mediaToolbar.newFolder') }}</KestrelUiButton
      >
    </template>
  </KestrelUiEmptyState>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .media-empty.ui-empty--page {
  margin: calc(-1 * var(--media-library-pad, 0px));
  min-block-size: max(calc(100% + 2 * var(--media-library-pad, 0px)), min(28rem, 55vh));
}
</style>
