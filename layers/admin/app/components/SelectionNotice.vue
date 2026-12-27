<script setup lang="ts">
import type { useSelectAll } from '#kestrel-admin/composables/useSelectAll'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ notice: NonNullable<ReturnType<typeof useSelectAll>['notice']['value']>; band?: boolean }>()
const emit = defineEmits<{ retry: [] }>()

const { t } = useT()
</script>

<template>
  <KestrelUiAlert :variant="notice.tone" :band="band">
    <KestrelUiMessageLines :text="notice.text" />
    <template v-if="notice.retry" #actions
      ><KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" @click="emit('retry')">{{
        t('common.retry')
      }}</KestrelUiButton></template
    >
  </KestrelUiAlert>
</template>
