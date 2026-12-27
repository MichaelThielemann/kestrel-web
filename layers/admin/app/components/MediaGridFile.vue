<script setup lang="ts">
import { computed, ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { VariantWatchEntry } from '../composables/useVariantWatch'
import { isDisclosed, provenanceLabelKey, provenanceOrigin, provenanceShortKey } from '../utils/provenance'
import { altTextMissing, folderOrigin, typeLabel } from '../utils/library'
import { textHit } from '../utils/text-hit'
import { fileChip } from '../utils/variant-state'
import { dimensionsLabel } from '../utils/media-crop'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'
import { useVariantChipText } from '#kestrel-admin/composables/useVariantChipText'

const props = defineProps<{
  file: MediaItem
  fresh?: VariantWatchEntry
  stalled?: boolean
  gated?: boolean
  refused?: string
  pick?: boolean
  showFolder?: boolean
  searchTerm?: string
  usage?: number | null
  usagePending?: boolean
  smallId?: string
}>()
const { t } = useT()
const { formatSize } = useAdminFormat()

const chip = computed(() => fileChip(props.file, props.fresh, props.stalled === true))
const chipText = useVariantChipText(() => chip.value ?? { state: 'pending' })
const chipNote = computed(() =>
  chip.value && (chip.value.state === 'failed' || chip.value.stalled) ? chipText.fullText.value : null,
)
const folderLabel = computed(() => folderOrigin(props.file.folder, t('media.topLevel')))
const ext = computed(() => typeLabel(props.file, t('media.typeFile')))
const nameEl = ref<HTMLElement | null>(null)
const nameClipped = useTruncated(nameEl, () => props.file.filename)
const isImage = computed(() => props.file.contentType.startsWith('image/'))
const meta = computed(() => {
  const size = formatSize(props.file.size)
  const lead =
    isImage.value && props.file.width != null && props.file.height != null
      ? (dimensionsLabel(props.file) ?? ext.value)
      : ext.value
  return `${lead} · ${size}`
})
const altMissing = computed(() => altTextMissing(props.file))
const hit = computed(() => (props.searchTerm ? textHit(props.file, props.searchTerm) : null))
</script>

<template>
  <span class="media-grid__thumb-wrap">
    <KestrelMediaThumb
      v-if="file.contentType.startsWith('image/')"
      :path="file.path"
      :version="file"
      class="media-grid__thumb"
      :content-type="file.contentType"
      :alt="file.alt ?? file.filename"
      :variants="fresh?.variants ?? file.variants ?? []"
      :pending="chip?.state === 'pending' && !chip.stalled"
    />
    <span v-else class="media-grid__badge" aria-hidden="true"
      ><span class="media-grid__badge-text">{{ ext }}</span></span
    >
    <KestrelUiBadge
      v-if="!pick && isDisclosed(file.provenance) && provenanceOrigin(file.provenance) !== 'unknown'"
      class="media-grid__ai"
    >
      <span class="media-grid__ai-short" aria-hidden="true">{{
        t(provenanceShortKey(provenanceOrigin(file.provenance)))
      }}</span>
      <span class="media-grid__ai-full">{{ t(provenanceLabelKey(provenanceOrigin(file.provenance))) }}</span>
    </KestrelUiBadge>
    <span v-if="refused" class="media-grid__processing media-grid__processing--wrap">{{ refused }}</span>
    <span v-else-if="gated" class="media-grid__processing">{{ t('media.pick.processing') }}</span>
    <KestrelMediaVariantChip
      v-else-if="chip"
      class="media-grid__variant-chip"
      :state="chip.state"
      :stalled="chip.stalled"
      :done="chip.done"
      :total="chip.total"
    />
  </span>
  <KestrelUiTooltip :disabled="!nameClipped">
    <span ref="nameEl" class="media-grid__name media-grid__name--file">{{ file.filename }}</span>
    <template #content>{{ file.filename }}</template>
  </KestrelUiTooltip>
  <span class="media-grid__meta">{{ meta }}</span>
  <KestrelMediaAltMissing v-if="altMissing" />
  <KestrelMediaTooSmall :item="file" :note-id="smallId" />
  <span v-if="chipNote && !refused && !gated" class="media-grid__note" aria-hidden="true">{{ chipNote }}</span>
  <span v-if="hit" class="media-grid__hit" data-test="text-hit">{{ t(`media.search.hit.${hit}`) }}</span>
  <span v-if="showFolder" class="media-grid__folder"
    ><KestrelUiClipped wrap :focusable="false" :text="folderLabel"
      ><bdi>{{ folderLabel }}</bdi></KestrelUiClipped
    ></span
  >
  <KestrelMediaUsageMark v-if="usage !== undefined" class="media-grid__usage" :count="usage" :pending="usagePending" />
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-grid__thumb-wrap {
  position: relative;
  width: 100%;
}
.media-grid__thumb {
  aspect-ratio: 4 / 3;
  width: 100%;
  object-fit: cover;
  border-radius: var(--k-radius-md);
  background: var(--k-bg-active);
  display: block;
}
.media-grid__thumb.media-thumb--pending {
  display: grid;
  place-items: center;
}
.media-grid__badge {
  display: flex;
  align-items: center;
  justify-content: center;
  min-inline-size: 0;
  padding-inline: var(--k-space-6);
  aspect-ratio: 4 / 3;
  width: 100%;
  border-radius: var(--k-radius-md);
  background: var(--k-bg-active);
  color: var(--k-text-secondary);
  font-weight: var(--k-weight-bold);
}
.media-grid__badge-text {
  min-inline-size: 0;
  max-inline-size: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.media-grid__ai.ui-badge {
  position: absolute;
  inset-block-start: var(--k-space-4);
  inset-inline-end: var(--k-space-4);
  max-inline-size: calc(100% - var(--k-space-8));
}
.media-grid__ai-full {
  @include mixins.sr-only;
}
.media-grid__processing {
  position: absolute;
  padding: 2px var(--k-space-4);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--k-on-accent);
}
.media-grid__processing {
  inset-inline: var(--k-space-4);
  bottom: var(--k-space-4);
  background: var(--k-media-scrim);
  color: var(--k-on-media);
  border-radius: var(--k-radius-sm);
}
.media-grid__processing--wrap {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  white-space: normal;
  overflow-wrap: anywhere;
}
.media-grid__variant-chip {
  position: absolute;
  inset-inline: var(--k-space-4);
  bottom: var(--k-space-4);
}
.media-grid__name--file {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  font-weight: var(--k-weight-medium);
}
.media-grid__meta {
  margin-block-start: calc(var(--k-space-4) * -1);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.media-grid__note {
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-secondary);
  overflow-wrap: anywhere;
}
.media-grid__usage {
  margin-block-start: calc(var(--k-space-4) * -1);
}
.media-grid__hit {
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-secondary);
  overflow-wrap: anywhere;
}
.media-grid__folder {
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-muted);
  margin-block-start: calc(var(--k-space-4) * -1);
}
</style>
