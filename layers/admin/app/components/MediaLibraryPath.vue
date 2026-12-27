<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ folder: string; folders: string[]; disabled?: boolean; trashTo: string; trashCount: number | null }>()
const emit = defineEmits<{ navigate: [string] }>()
const { t } = useT()
</script>

<template>
  <KestrelMediaPathBar
    :folder="folder"
    :folders="folders"
    :disabled="disabled"
    @navigate="(path) => emit('navigate', path)"
  >
    <template v-if="trashCount !== null" #end>
      <KestrelUiButton variant="ghost" size="sm" icon="trash" :to="trashTo" data-test="media-trash-entry">{{
        t('media.trash.entry', { n: trashCount })
      }}</KestrelUiButton>
    </template>
  </KestrelMediaPathBar>
</template>
