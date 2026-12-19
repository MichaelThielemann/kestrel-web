<script setup lang="ts">
import type { PrunePreview } from '#kestrel-admin/actions/system'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

defineProps<{ target: PrunePreview | null; busy: boolean; error: DisplayText | null }>()
const emit = defineEmits<{ close: []; confirm: [] }>()

const { t, lang } = useT()
</script>

<template>
  <KestrelUiDialog :open="target !== null" :title="t('images.pruneOrphans')" @update:open="(v) => { if (!v) emit('close') }">
    <div v-if="target" class="ui-dialog__stack">
      <p>{{ t(`images.pruneConfirm_${pluralRule(lang, target.sizes.length)}`, { sizes: target.sizes.join(', '), variants: t(`images.variantFiles_${pluralRule(lang, target.variants)}`, { n: target.variants }) }) }}</p>
      <KestrelUiAlert variant="warning">{{ t('images.prunePublishedLoss') }}</KestrelUiAlert>
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    </div>
    <template #footer>
      <KestrelUiButton variant="ghost" :disabled="busy" @click="emit('close')">{{ t('common.cancel') }}</KestrelUiButton>
      <KestrelUiButton variant="danger-primary" :loading="busy" @click="emit('confirm')">{{ t('images.pruneOrphans') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>
