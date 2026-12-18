<script setup lang="ts">
import { computed } from 'vue'
import type { UploadRefusal } from '../composables/useMediaIntake'
import { useT } from '#kestrel-admin/composables/useT'

const SHOWN_NAMES = 5
const NAMES_MARK = '\u0001'

const props = defineProps<{ refusal: UploadRefusal; types: string; inline?: boolean }>()
const emit = defineEmits<{ dismiss: [] }>()
const { t } = useT()

const shown = computed(() => props.refusal.names.slice(0, SHOWN_NAMES))
const more = computed(() => {
  const rest = props.refusal.names.length - SHOWN_NAMES
  return rest > 0 ? ` ${t('media.pick.uploadRefusedMore', { count: rest })}` : ''
})
const sentence = computed(() => {
  const [before = '', after = ''] = t('media.pick.uploadRefused', { types: props.types, names: NAMES_MARK }).split(NAMES_MARK)
  return { before, after }
})
const live = computed(() => (props.inline || props.refusal.quiet ? 'off' : 'auto'))
</script>

<template>
  <KestrelUiAlert variant="warning" :live="live" class="media-upload-refused" :class="{ 'media-upload-refused--inline': inline }">
    <span class="media-upload-refused__row">
      <span class="media-upload-refused__text" data-test="media-upload-refused">{{ sentence.before }}<template v-for="(name, i) in shown" :key="i"><span class="media-upload-refused__name"><bdi>{{ name }}</bdi>{{ i < shown.length - 1 ? ',' : '' }}</span>{{ i < shown.length - 1 ? ' ' : '' }}</template>{{ more }}{{ sentence.after }}</span>
      <KestrelUiButton v-if="!inline" size="sm" variant="ghost" icon="x" :aria-label="t('toast.dismiss')" data-test="media-upload-refused-dismiss" @click="emit('dismiss')" />
    </span>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.ui-alert.media-upload-refused { padding: var(--k-space-4) var(--k-space-4) var(--k-space-4) var(--k-space-10); }
.ui-alert.media-upload-refused--inline { margin-block-end: var(--k-space-8); padding: var(--k-space-6) var(--k-space-10); }
.media-upload-refused__row { display: flex; align-items: center; gap: var(--k-space-6); }
.media-upload-refused__text { flex: 1 1 auto; min-inline-size: 0; }
.media-upload-refused__name { display: inline-block; max-inline-size: 100%; overflow-wrap: anywhere; }
</style>
