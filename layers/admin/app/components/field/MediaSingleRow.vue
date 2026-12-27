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
  pending?: boolean
  disabled?: boolean
  readonly?: boolean
  canCrop: boolean
  canReplace: boolean
  controlId?: string
  describedby?: string
  invalid?: boolean
  warning?: boolean
}>()
const emit = defineEmits<{ crop: []; replace: []; remove: [] }>()

const { t } = useT()
const { formatSize } = useAdminFormat()

const shownName = computed(
  () => props.item?.filename ?? props.trashedName ?? t(props.pending ? 'common.loading' : 'field.media.notFound'),
)
const meta = computed(() => {
  const item = props.item
  if (!item) return ''
  const kind =
    item.width != null && item.height != null && item.contentType.startsWith('image/')
      ? (dimensionsLabel(item) ?? typeLabel(item, t('media.typeFile')))
      : typeLabel(item, t('media.typeFile'))
  return `${kind} · ${formatSize(item.size).replaceAll(' ', '\u00A0')}`
})
const altMissing = computed(
  () => props.item !== null && props.item.contentType.startsWith('image/') && !(props.item.alt ?? '').trim(),
)
const trashedId = useId()
const altId = useId()
const trashed = computed(() => !props.item && props.trashedName !== undefined)
const missing = computed(() => !props.item && !trashed.value)
const replaceName = computed(() =>
  missing.value ? t('field.media.replaceMissing') : t('field.media.replaceName', { name: shownName.value }),
)
const removeName = computed(() =>
  missing.value ? t('field.media.removeMissing') : t('field.media.remove', { name: shownName.value }),
)
const description = computed(
  () =>
    [props.describedby, trashed.value ? trashedId : undefined, altMissing.value ? altId : undefined]
      .filter(Boolean)
      .join(' ') || undefined,
)
</script>

<template>
  <div class="field-media-row">
    <div
      :id="readonly ? controlId : undefined"
      class="field-media__item"
      :class="{ 'field-media__item--readonly': readonly, 'is-invalid': invalid, 'is-warning': warning }"
      :role="readonly ? 'group' : undefined"
      :tabindex="readonly ? 0 : undefined"
      :aria-label="readonly ? `${name}: ${[shownName, meta].filter(Boolean).join(', ')}` : undefined"
      :aria-describedby="readonly ? description : undefined"
    >
      <KestrelMediaThumb
        :path="item?.path ?? null"
        :version="item ?? undefined"
        class="field-media-row__thumb"
        :content-type="item?.contentType"
        :alt="''"
      />
      <span class="field-media-row__text">
        <KestrelUiClipped class="field-media__filename" :text="shownName">{{ shownName }}</KestrelUiClipped>
        <span v-if="meta" class="field-media-row__meta">{{ meta }}</span>
        <span v-else-if="trashed" :id="trashedId" class="field-media__trashed">{{ t('field.media.trashed') }}</span>
      </span>
      <span class="field-media-row__actions">
        <KestrelUiTooltip v-if="canCrop && !readonly">
          <KestrelUiButton
            variant="icon"
            size="sm"
            class="field-media__crop"
            :disabled="disabled"
            :aria-label="t('mediaCrop.openFor', { name: shownName })"
            @click="emit('crop')"
            ><KestrelUiIcon name="crop" :size="16"
          /></KestrelUiButton>
          <template #content>{{ t('mediaCrop.openFor', { name: shownName }) }}</template>
        </KestrelUiTooltip>
        <KestrelUiTooltip v-if="canReplace && !readonly">
          <KestrelUiButton
            :id="controlId"
            variant="icon"
            size="sm"
            class="field-media__replace"
            :disabled="disabled"
            :aria-label="replaceName"
            :aria-invalid="invalid ? 'true' : undefined"
            :aria-describedby="describedby"
            @click="emit('replace')"
            ><KestrelUiIcon name="refresh" :size="16"
          /></KestrelUiButton>
          <template #content>{{ replaceName }}</template>
        </KestrelUiTooltip>
        <KestrelUiTooltip v-if="!readonly">
          <KestrelUiButton
            variant="icon"
            size="sm"
            class="field-media__remove"
            :disabled="disabled"
            :aria-label="removeName"
            @click="emit('remove')"
            ><KestrelUiIcon name="x" :size="16"
          /></KestrelUiButton>
          <template #content>{{ removeName }}</template>
        </KestrelUiTooltip>
      </span>
    </div>
    <KestrelUiNoteLine v-if="altMissing" :id="altId" tone="warning" size="sm" toned data-test="media-alt-warning">{{
      t('media.altMissing')
    }}</KestrelUiNoteLine>
  </div>
</template>

<style lang="scss" scoped>
@use '../../assets/scss/media-row';
@use '../../assets/scss/mixins';

.field-media-row {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
  align-self: stretch;
  min-width: 0;
}
.field-media__item {
  @include mixins.focus-ring;
  display: flex;
  align-items: center;
  gap: var(--k-space-8);
  min-width: 0;
  @include media-row.box;
}
.field-media__item--readonly {
  background: var(--k-bg-subtle);
}
.field-media__item.is-warning {
  @include mixins.warning-frame;
}
.field-media__item.is-invalid {
  @include mixins.invalid-frame;
}
.field-media__replace[aria-invalid='true']:focus {
  @include mixins.field-ring;
}
.field-media-row__thumb {
  display: grid;
  place-items: center;
  flex: none;
  object-fit: cover;
  overflow: hidden;
  @include media-row.thumb;

  :deep(svg) {
    width: var(--k-icon-md);
    height: var(--k-icon-md);
  }
}
.field-media-row__text {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
}
.field-media-row__text :deep(.field-media__filename) {
  @include media-row.name;
}
.field-media-row__meta {
  @include media-row.meta;
}
.field-media__trashed {
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-warning-text);
}
.field-media-row__actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--k-space-2);
}
</style>
