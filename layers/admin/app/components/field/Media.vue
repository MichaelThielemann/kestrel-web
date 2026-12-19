<script setup lang="ts">
import { ref, computed, inject, watch } from 'vue'
import type { ListPage, MediaItem } from '#kestrel-admin/types/api'
import type { FieldComponentProps } from '../../utils/field-component'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { commonFolder } from '#kestrel-admin/utils/library'
import { isInsertable } from '#kestrel-admin/utils/media-insert'
import { onMediaChanged, onMediaFramed, onMediaRemoved } from '#kestrel-admin/composables/useMediaChanges'
import { lookUpMedia } from '#kestrel-admin/composables/useMediaPick'
import { useMediaSettle } from '#kestrel-admin/composables/useMediaSettle'
import { blockImageSizesKey, canFrame } from '#kestrel-admin/utils/media-crop'
import { failureText } from '#kestrel-admin/utils/api-failure'
import { findTrashed } from '#kestrel-admin/composables/useMediaTrash'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { reorderShown } from '#kestrel-admin/utils/reorder'

const props = defineProps<FieldComponentProps>()
const model = defineModel<string | string[] | null>()

const api = useAdminApi()
const capabilities = useCapabilities()
const { t } = useT()
const options = computed(() => {
  const field = props.field
  return fieldIs(field, 'media') ? field.options : undefined
})
const required = computed(() => !!props.field.required)
const multiple = computed(() => !!options.value?.multiple)
const accept = computed(() => options.value?.accept ?? 'any')
const pickerOpen = ref(false)
const blockSizes = inject(blockImageSizesKey, null)
const openingSizes = computed(() => blockSizes?.value ?? [])

const ids = computed<string[]>(() => {
  const v = model.value
  if (multiple.value) return Array.isArray(v) ? v : []
  return typeof v === 'string' && v ? [v] : []
})

const meta = ref<Record<string, MediaItem | null>>({})
const trashed = ref<Record<string, string>>({})
const processingError = ref('')
const loadFailed = ref(false)

function removeId(id: string) {
  if (multiple.value) model.value = (Array.isArray(model.value) ? model.value : []).filter((x) => x !== id)
  else model.value = null
}

async function resolve(missing: string[]) {
  if (!missing.length) return
  loadFailed.value = false
  for (const id of missing) meta.value[id] = null
  if (!capabilities.has('listMedia')) return
  try {
    const page = await api<ListPage<MediaItem>>(capabilities.route('listMedia'), { query: { ids: missing.join(','), locale: props.locale } })
    for (const item of page.items) meta.value[item.id] = item
    const unresolved = missing.filter((id) => !meta.value[id])
    for (const [id, filename] of await findTrashed(api, capabilities, unresolved)) trashed.value[id] = filename
  } catch {
    meta.value = Object.fromEntries(Object.entries(meta.value).filter(([id, item]) => item !== null || !missing.includes(id)))
    loadFailed.value = true
  }
}

const reload = () => resolve(ids.value.filter((id) => !(id in meta.value)))

watch(ids, (list) => resolve(list.filter((id) => !(id in meta.value))), { immediate: true })

function reresolve(changed: readonly string[]) {
  const held = ids.value.filter((id) => changed.includes(id))
  if (!held.length) return
  const keep = <T>(record: Record<string, T>) => Object.fromEntries(Object.entries(record).filter(([id]) => !held.includes(id)))
  meta.value = keep(meta.value)
  trashed.value = keep(trashed.value)
  return resolve(held)
}
onMediaRemoved(reresolve)
onMediaChanged(({ restored }) => reresolve(restored))

const resolved = computed(() => ids.value.map((id) => ({ id, item: meta.value[id] ?? null })))
const viewOnly = useViewOnly()
const pickLabel = computed(() => (multiple.value ? t('field.media.add') : resolved.value.length ? t('field.media.replace') : t('field.media.select')))
const listed = computed(() => (loadFailed.value ? resolved.value.filter((r) => r.item !== null || trashed.value[r.id] !== undefined) : resolved.value))

async function refresh(id: string) {
  if (!ids.value.includes(id) || !capabilities.has('listMedia')) return
  try {
    const page = await api<ListPage<MediaItem>>(capabilities.route('listMedia'), { query: { ids: id, locale: props.locale } })
    const item = page.items.find((found) => found.id === id)
    if (item && ids.value.includes(id)) meta.value[id] = item
  } catch {
    return
  }
}
useMediaSettle(() => resolved.value.map((r) => r.item), (id) => { void refresh(id) })
const storedHint = computed(() => (resolved.value.some((r) => r.item !== null && !isInsertable(r.item)) ? t('field.media.storedProcessing') : ''))
const trashedHint = computed(() => (resolved.value.some((r) => r.item === null && trashed.value[r.id] !== undefined) ? t('field.media.trashedHint') : ''))

const initialFolder = computed(() => (resolved.value.length ? commonFolder(resolved.value.map((r) => r.item?.folder ?? '')) : undefined))

const cropItem = ref<MediaItem | null>(null)
const cropOpen = ref(false)
const canCrop = (item: MediaItem | null) => capabilities.has('setMediaFraming') && canFrame(item)
function openCrop(item: MediaItem) {
  cropItem.value = item
  cropOpen.value = true
}
function openCropFor(id: string) {
  const item = meta.value[id]
  if (item) openCrop(item)
}
function onFramed(item: MediaItem) {
  if (item.id in meta.value) meta.value[item.id] = item
}
onMediaFramed(onFramed)

const nameOf = (id: string, item: MediaItem | null) => item?.filename ?? trashed.value[id] ?? t('field.media.notFound')

const sortItems = computed(() => listed.value.map((r) => ({ key: r.id, label: nameOf(r.id, r.item) })))
const missingIds = computed(() => listed.value.filter((r) => r.item === null).map((r) => r.id))
const itemOf = (id: string) => meta.value[id] ?? null
function moveItem(from: number, to: number) {
  model.value = reorderShown(ids.value, listed.value.map((r) => r.id), from, to)
}

async function onConfirm(picked: string[]) {
  processingError.value = ''
  const newIds = picked.filter((id) => !ids.value.includes(id))
  if (newIds.length && capabilities.has('listMedia')) {
    const found = new Map<string, MediaItem>()
    try {
      for (const item of await lookUpMedia(api, capabilities.route('listMedia'), newIds, props.locale)) found.set(item.id, item)
    } catch (e) {
      processingError.value = failureText(t, t('field.media.lookupFailed'), toApiError(e))
      return
    }
    for (const [id, item] of found) meta.value[id] = item
    if (newIds.some((id) => !found.has(id))) {
      processingError.value = t('field.media.gone')
      return
    }
    if ([...found.values()].some((item) => !isInsertable(item))) {
      processingError.value = t('field.media.processing')
      return
    }
  }
  if (multiple.value) {
    const kept = ids.value.filter((id) => picked.includes(id))
    model.value = [...new Set([...kept, ...picked])]
  } else model.value = picked[0] ?? null
}
</script>

<template>
  <KestrelUiField :id="id" :label="name" :hint="hint" :error="error" :required="required">
    <template #default="f">
      <div class="field-media">
        <KestrelUiAlert v-if="processingError" variant="error"><KestrelUiMessageLines :text="processingError" /></KestrelUiAlert>
        <KestrelUiAlert v-else-if="storedHint" variant="info">{{ storedHint }}</KestrelUiAlert>
        <KestrelUiAlert v-if="trashedHint" variant="warning">{{ trashedHint }}</KestrelUiAlert>
        <KestrelUiAlert v-if="loadFailed" variant="warning">
          <p class="field-media__failed">{{ t('field.media.loadFailed') }}</p>
          <KestrelUiButton type="button" size="sm" variant="secondary" icon="rotate-cw" data-test="media-reload" @click="reload">{{ t('field.media.reload') }}</KestrelUiButton>
        </KestrelUiAlert>
        <KestrelUiSortList
          v-if="multiple"
          class="field-media__list"
          :items="sortItems"
          :label="name"
          :reorderable="!disabled"
          :removable="!disabled"
          :warnings="missingIds"
          :described-by="f['aria-describedby']"
          :invalid="!!error"
          @move="moveItem"
          @remove="removeId"
        >
          <template #lead="{ item }">
            <KestrelMediaThumb :path="itemOf(item.key)?.path ?? null" class="field-media__row-thumb" :content-type="itemOf(item.key)?.contentType" :alt="''" />
          </template>
          <template #label="{ item }">
            <span class="field-media__filename">{{ item.label }}</span>
          </template>
          <template #meta="{ item }">
            <span v-if="!itemOf(item.key) && trashed[item.key] !== undefined" class="field-media__trashed field-media__trashed--row">{{ t('field.media.trashed') }}</span>
          </template>
          <template #actions="{ item }">
            <span v-if="canCrop(itemOf(item.key))" class="field-media__row-action">
              <KestrelUiTooltip>
                <KestrelUiButton variant="icon" class="field-media__row-crop" :disabled="disabled" :aria-label="t('mediaCrop.openFor', { name: item.label })" @click="openCropFor(item.key)"><KestrelUiIcon name="crop" :size="16" /></KestrelUiButton>
                <template #content>{{ t('mediaCrop.openFor', { name: item.label }) }}</template>
              </KestrelUiTooltip>
            </span>
          </template>
        </KestrelUiSortList>
        <ul v-else-if="listed.length" class="field-media__items">
          <li v-for="r in listed" :key="r.id" class="field-media__item">
            <KestrelMediaThumb :path="r.item?.path ?? null" class="field-media__thumb" :content-type="r.item?.contentType" :alt="r.item?.alt ?? r.item?.filename ?? ''" />
            <span class="field-media__filename">{{ nameOf(r.id, r.item) }}</span>
            <span v-if="!r.item && trashed[r.id] !== undefined" class="field-media__trashed">{{ t('field.media.trashed') }}</span>
            <KestrelUiButton v-if="r.item && canCrop(r.item)" variant="icon" class="field-media__crop" :disabled="disabled" :aria-label="t('mediaCrop.openFor', { name: nameOf(r.id, r.item) })" @click="r.item && openCrop(r.item)"><KestrelUiIcon name="crop" size="1rem" /></KestrelUiButton>
            <KestrelUiButton v-if="!disabled" variant="icon" class="field-media__remove" :aria-label="t('field.media.remove', { name: nameOf(r.id, r.item) })" @click="removeId(r.id)"><KestrelUiIcon name="x" size="1rem" /></KestrelUiButton>
          </li>
        </ul>
        <KestrelUiTextInput v-if="viewOnly && !ids.length" :id="f.id" class="field-media__read" :model-value="t('field.media.empty')" readonly :aria-describedby="f['aria-describedby']" />
        <p v-else-if="!ids.length" class="field-media__empty">{{ t('field.media.empty') }}</p>
        <KestrelUiButton
          v-if="!disabled && capabilities.has('listMediaFolders')"
          :id="f.id"
          type="button"
          variant="secondary"
          class="field-media__pick"
          :aria-label="name ? `${pickLabel}, ${name}` : undefined"
          :aria-invalid="f['aria-invalid']"
          :aria-describedby="f['aria-describedby']"
          @click="pickerOpen = true"
        >
          {{ pickLabel }}
        </KestrelUiButton>
      </div>
      <KestrelMediaCropEditor v-if="cropItem" v-model:open="cropOpen" :item="cropItem" :sizes="openingSizes" @saved="onFramed" />
      <KestrelMediaPicker v-model:open="pickerOpen" :multiple="multiple" :accept="accept" :initial-folder="initialFolder" :initial-selected="ids" @confirm="onConfirm" />
    </template>
  </KestrelUiField>
</template>

<style lang="scss" scoped>
.field-media { display: flex; flex-direction: column; gap: var(--k-space-6); align-items: flex-start; }
.field-media__list { align-self: stretch; }
.field-media__read { align-self: stretch; }
.field-media__pick[aria-invalid='true'] { border-color: var(--k-danger); box-shadow: inset 0 0 0 var(--k-line) var(--k-danger); }
.field-media__pick[aria-invalid='true']:focus { outline: var(--k-focus-width) solid var(--k-focus-ring); outline-offset: var(--k-focus-offset); }
.field-media__row-thumb { display: grid; place-items: center; width: 32px; height: 28px; object-fit: cover; }
.field-media__list :deep(.field-media__row-thumb svg) { width: var(--k-icon-md); height: var(--k-icon-md); }
.field-media__row-action { display: inline-flex; }
.field-media__trashed--row { flex: none; padding-inline: var(--k-space-4); }
.field-media__list :deep(.field-media__filename) { max-width: none; font-size: var(--k-text-md); line-height: var(--k-leading-md); color: var(--k-text); }
.field-media__row-crop { width: var(--k-h-control-sm); height: var(--k-h-control-sm); }
.field-media__items { display: flex; flex-wrap: wrap; gap: var(--k-space-6); list-style: none; margin: 0; padding: 0; }
.field-media__item { position: relative; display: flex; flex-direction: column; gap: var(--k-space-4); width: 80px; }
.field-media__thumb { width: 80px; height: 80px; object-fit: cover; border-radius: var(--k-radius-md); background: var(--k-bg-canvas); border: 1px solid var(--k-border); }
.field-media__filename { max-width: 80px; font-size: var(--k-text-sm); line-height: var(--k-leading-sm); color: var(--k-text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.field-media__trashed {
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-warning-text);
}

.field-media__crop,
.field-media__remove {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 1.75rem;
  height: 1.75rem;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: var(--k-radius-full);
  background: var(--k-media-scrim);
  color: var(--k-on-media);
  box-shadow: 0 0 0 1px var(--k-media-edge);
  cursor: pointer;
  line-height: 1;
  transition: background var(--k-duration) var(--k-ease),
    transform var(--k-duration) var(--k-ease),
    box-shadow var(--k-duration) var(--k-ease);
}
.field-media__crop { top: calc(80px - 1.75rem - 4px); }
@media (hover: hover) {
  .field-media__crop:hover {
    background: var(--k-accent);
    color: var(--k-on-accent);
    box-shadow: 0 0 0 1px var(--k-media-edge-strong), var(--k-shadow-popover);
    transform: scale(1.08);
  }
  .field-media__remove:hover {
    background: var(--k-danger);
    color: var(--k-on-danger);
    box-shadow: 0 0 0 1px var(--k-media-edge-strong), var(--k-shadow-popover);
    transform: scale(1.08);
  }
}
.field-media__crop:focus-visible,
.field-media__remove:focus-visible { outline: var(--k-focus-width) solid var(--k-focus-ring); outline-offset: var(--k-focus-offset); }
@media (prefers-reduced-motion: reduce) {
  .field-media__crop,
  .field-media__remove { transition: none; }
  .field-media__crop:hover,
  .field-media__remove:hover { transform: none; }
}

.field-media__failed { margin: 0 0 var(--k-space-6); }
.field-media__empty { color: var(--k-text-secondary); font-size: var(--k-text-md); line-height: var(--k-leading-md); margin: 0; }
</style>
