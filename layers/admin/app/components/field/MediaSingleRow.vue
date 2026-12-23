<script setup lang="ts">
import { computed, useId } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { dimensionsLabel } from '../../utils/media-crop'
import { typeLabel } from '../../utils/library'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  item: MediaItem | null
  name: string
  trashedName?: string
  disabled?: boolean
  readonly?: boolean
  canCrop: boolean
  canReplace: boolean
  controlId?: string
  describedby?: string
  invalid?: boolean
}>()
const emit = defineEmits<{ crop: []; replace: []; remove: [] }>()

const { t } = useT()
const { formatSize } = useAdminFormat()

const shownName = computed(() => props.item?.filename ?? props.trashedName ?? t('field.media.notFound'))
const meta = computed(() => {
  const item = props.item
  if (!item) return ''
  const kind = dimensionsLabel(item) !== '—' && item.contentType.startsWith('image/') ? dimensionsLabel(item) : typeLabel(item, t('media.typeFile'))
  return `${kind} · ${formatSize(item.size)}`
})
const altMissing = computed(() => props.item !== null && props.item.contentType.startsWith('image/') && !(props.item.alt ?? '').trim())
const trashedId = useId()
const altId = useId()
const trashed = computed(() => !props.item && props.trashedName !== undefined)
const description = computed(() => [props.describedby, trashed.value ? trashedId : undefined, altMissing.value ? altId : undefined].filter(Boolean).join(' ') || undefined)
</script>

<template>
  <div class="field-media-row">
    <div
      :id="readonly ? controlId : undefined" class="field-media__item" :class="{ 'field-media__item--readonly': readonly }" :role="readonly ? 'group' : undefined" :tabindex="readonly ? 0 : undefined"
      :aria-label="readonly ? `${name}: ${[shownName, meta].filter(Boolean).join(', ')}` : undefined" :aria-describedby="readonly ? description : undefined"
    >
      <KestrelMediaThumb :path="item?.path ?? null" class="field-media-row__thumb" :content-type="item?.contentType" :alt="''" />
      <span class="field-media-row__text">
        <KestrelUiClipped class="field-media__filename" :text="shownName">{{ shownName }}</KestrelUiClipped>
        <span v-if="meta" class="field-media-row__meta">{{ meta }}</span>
        <span v-else-if="trashed" :id="trashedId" class="field-media__trashed">{{ t('field.media.trashed') }}</span>
      </span>
      <span class="field-media-row__actions">
        <KestrelUiTooltip v-if="canCrop && !readonly">
          <KestrelUiButton variant="icon" size="sm" class="field-media__crop" :disabled="disabled" :aria-label="t('mediaCrop.openFor', { name: shownName })" @click="emit('crop')"><KestrelUiIcon name="crop" :size="16" /></KestrelUiButton>
          <template #content>{{ t('mediaCrop.openFor', { name: shownName }) }}</template>
        </KestrelUiTooltip>
        <KestrelUiTooltip v-if="canReplace && !disabled && !readonly">
          <KestrelUiButton
            :id="controlId" variant="icon" size="sm" class="field-media__replace" :aria-label="t('field.media.replaceName', { name: shownName })" :aria-invalid="invalid ? 'true' : undefined" :aria-describedby="describedby"
            @click="emit('replace')"
          ><KestrelUiIcon name="refresh" :size="16" /></KestrelUiButton>
          <template #content>{{ t('field.media.replaceName', { name: shownName }) }}</template>
        </KestrelUiTooltip>
        <KestrelUiTooltip v-if="!disabled && !readonly">
          <KestrelUiButton variant="icon" size="sm" class="field-media__remove" :aria-label="t('field.media.remove', { name: shownName })" @click="emit('remove')"><KestrelUiIcon name="x" :size="16" /></KestrelUiButton>
          <template #content>{{ t('field.media.remove', { name: shownName }) }}</template>
        </KestrelUiTooltip>
      </span>
    </div>
    <p v-if="altMissing" :id="altId" class="field-media-row__warning" data-test="media-alt-warning"><KestrelUiIcon name="triangle-alert" :size="14" aria-hidden="true" />{{ t('field.media.altMissing') }}</p>
  </div>
</template>

<style lang="scss" scoped>
@use '../../assets/scss/mixins';

.field-media-row { display: flex; flex-direction: column; gap: var(--k-space-4); align-self: stretch; min-width: 0; }
.field-media__item {
  @include mixins.focus-ring;
  display: flex;
  align-items: center;
  gap: var(--k-space-8);
  min-width: 0;
  padding: var(--k-space-4);
  background: var(--k-bg-surface);
  border: var(--k-line) solid var(--k-border);
  border-radius: var(--k-radius-md);
}
.field-media__item--readonly { background: var(--k-bg-subtle); }
.field-media-row__thumb {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  object-fit: cover;
  border-radius: var(--k-radius-sm);
  background: var(--k-bg-active);
  overflow: hidden;

  :deep(svg) { width: var(--k-icon-md); height: var(--k-icon-md); }
}
.field-media-row__text { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; }
.field-media-row__text :deep(.field-media__filename) { font-size: var(--k-text-md); line-height: var(--k-leading-md); font-weight: var(--k-weight-semibold); color: var(--k-text); }
.field-media-row__meta { font-size: var(--k-text-sm); line-height: var(--k-leading-sm); color: var(--k-text-muted); }
.field-media__trashed { font-size: var(--k-text-sm); line-height: var(--k-leading-sm); color: var(--k-warning-text); }
.field-media-row__actions { display: flex; flex: none; align-items: center; gap: var(--k-space-2); }
.field-media-row__warning {
  display: flex;
  align-items: center;
  gap: var(--k-space-4);
  margin: 0;
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-warning-text);
}
</style>
