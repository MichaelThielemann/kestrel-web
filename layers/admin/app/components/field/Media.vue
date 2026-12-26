<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { ref, computed, inject, onBeforeUnmount, watch } from 'vue'
import type { ListPage, MediaItem } from '#kestrel-admin/types/api'
import type { FieldComponentProps } from '../../utils/field-component'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { entryLimits, limitState } from '#kestrel-admin/utils/kestrel'
import { commonFolder } from '#kestrel-admin/utils/library'
import { isInsertable } from '#kestrel-admin/utils/media-insert'
import { onMediaChanged, onMediaFramed, onMediaRemoved } from '#kestrel-admin/composables/useMediaChanges'
import { lookUpMedia } from '#kestrel-admin/utils/media-lookup'
import { useMediaSettle } from '#kestrel-admin/composables/useMediaSettle'
import { blockImageSizesKey, canFrame } from '#kestrel-admin/utils/media-crop'
import { apiErrorDisplay, withOwnFix } from '#kestrel-admin/utils/api-failure'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { useMediaCapabilities } from '#kestrel-admin/composables/useMediaCapabilities'
import { searchTrash } from '#kestrel-admin/composables/useMediaTrash'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { reorderShown } from '#kestrel-admin/utils/reorder'
import { causeAndFix, pluralRule } from '#kestrel-admin/utils/validation-text'
import { editorFormContextKey, fieldScopeKey } from '../../utils/editor-form-context'
import { rowPathKey } from '../../utils/row-memory'
import { fitNotice, uploadedEntries } from '../../utils/uploaded-entries'
import { useMediaFieldUpload } from '#kestrel-admin/composables/useMediaFieldUpload'
import type { UploadField } from '#kestrel-admin/composables/useFieldUploads'
import { useUploadRowFocus } from '#kestrel-admin/composables/useUploadRowFocus'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { uploadQuestion } from '../../utils/questions'
import { leavesContent } from '../../utils/route-update'
import { matchesMediaAccept, mediaAcceptPatterns } from '#kestrel-core/app/utils/media-accept'
import { mediaTypeFieldText } from '#kestrel-admin/utils/media-type-text'
import { missingFieldText } from '#kestrel-admin/utils/refusal-lines'
import { MEDIA_TARGET } from '#kestrel-core/held-references'

const props = defineProps<FieldComponentProps>()
const model = defineModel<string | string[] | null>()

const api = useAdminApi()
const capabilities = useCapabilities()
const { seesEveryFile } = useMediaCapabilities()
const { t, lang } = useT()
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
const absent = ref<ReadonlySet<string>>(new Set())
const processingError = ref<DisplayText>('')
const loadFailure = ref<DisplayText | null>(null)

function removeId(id: string) {
  if (multiple.value) model.value = (Array.isArray(model.value) ? model.value : []).filter((x) => x !== id)
  else model.value = null
}

async function resolve(missing: string[]) {
  if (!missing.length) return
  loadFailure.value = null
  for (const id of missing) meta.value[id] = null
  if (!capabilities.has('listMedia')) return
  try {
    for (const item of await lookUpMedia(api, capabilities.route('listMedia'), missing, props.locale)) meta.value[item.id] = item
    const unresolved = missing.filter((id) => !meta.value[id])
    const { found, whole } = await searchTrash(api, capabilities, unresolved)
    for (const [id, filename] of found) trashed.value[id] = filename
    if (whole && seesEveryFile.value) absent.value = new Set([...absent.value, ...unresolved.filter((id) => !found.has(id))])
  } catch (e) {
    meta.value = Object.fromEntries(Object.entries(meta.value).filter(([id, item]) => item !== null || !missing.includes(id)))
    loadFailure.value = apiErrorDisplay(t, e, t('field.media.loadFailed'))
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
  absent.value = new Set([...absent.value].filter((id) => !held.includes(id)))
  return resolve(held)
}
onMediaRemoved(reresolve)
onMediaChanged(({ restored }) => reresolve(restored))

const resolved = computed(() => ids.value.map((id) => ({ id, item: meta.value[id] ?? null })))
const viewOnly = useViewOnly()
const canLibrary = computed(() => capabilities.has('listMediaFolders'))
const canUpload = computed(() => capabilities.has('uploadMedia'))
const max = computed(() => entryLimits(props.field).max)
const limit = computed(() => limitState(ids.value.length, max.value))
const atLimit = computed(() => limit.value.full || limit.value.over)
const counter = computed(() => {
  if (!multiple.value || viewOnly.value) return undefined
  if (max.value !== undefined) return t(`field.media.count_of_${pluralRule(lang.value, max.value)}`, { n: ids.value.length, max: max.value })
  if (!ids.value.length) return undefined
  return t(`field.media.count_${pluralRule(lang.value, ids.value.length)}`, { n: ids.value.length })
})
const limitWarning = computed(() => {
  if (!multiple.value || viewOnly.value || max.value === undefined) return undefined
  if (limit.value.over) return t('field.media.over_limit', { n: ids.value.length, max: max.value })
  return limit.value.full ? t(`field.media.limit_reached_${pluralRule(lang.value, max.value)}`, { count: max.value }) : undefined
})
const refusals = computed(() => {
  const patterns = mediaAcceptPatterns(accept.value)
  return Object.fromEntries(resolved.value.flatMap(({ id, item }) => (item === null || matchesMediaAccept(item.contentType, patterns) ? [] : [[id, mediaTypeFieldText(t, patterns ?? [], item.contentType)]])))
})
const typeWarning = computed(() => (viewOnly.value ? undefined : resolved.value.map(({ id }) => refusals.value[id]).find((text) => text !== undefined)))
const missingWarning = computed(() => {
  const n = ids.value.filter((id) => absent.value.has(id)).length
  if (n === 0 || viewOnly.value) return undefined
  if (!multiple.value) return missingFieldText(t, [MEDIA_TARGET])
  const rule = pluralRule(lang.value, n)
  return causeAndFix(t, t(`field.media.missingInList_${rule}`, { n }), t(`field.media.missingInList.fix_${rule}`))
})
const warning = computed(() => (limit.value.over ? limitWarning.value : undefined) ?? typeWarning.value ?? missingWarning.value ?? limitWarning.value ?? props.gap)
const altMissing = (id: string) => {
  const item = meta.value[id]
  return !!item && item.contentType.startsWith('image/') && !(item.alt ?? '').trim()
}
const listed = computed(() => (loadFailure.value !== null ? resolved.value.filter((r) => r.item !== null || trashed.value[r.id] !== undefined) : resolved.value))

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

const uploadField: UploadField = {
  name: () => props.name,
  accept: () => accept.value,
  multiple: () => multiple.value,
  max: () => max.value,
  folder: () => initialFolder.value ?? '',
  snapshot: () => JSON.stringify(model.value ?? null),
  apply(items, unchanged) {
    processingError.value = ''
    for (const item of items) meta.value[item.id] = item
    const result = uploadedEntries(t, lang.value, ids.value, items.map((item) => item.id), { multiple: multiple.value, max: max.value, unchanged })
    if (result.value !== undefined) model.value = result.value
    if (result.notice !== undefined) uploadNotice.value = result.notice
  },
}
const uploads = inject(editorFormContextKey, null)?.uploads
const address = props.fieldKey === undefined ? null : `${inject(rowPathKey, null) ?? inject(fieldScopeKey, null) ?? ''}/${props.fieldKey}`
const session = uploads && address !== null ? uploads.session(address, uploadField) : null
const uploadNotice = ref(session?.left.value ?? '')
if (session) {
  session.left.value = ''
  onBeforeUnmount(session.attach(uploadField))
}
const intake = session?.intake ?? useMediaFieldUpload({
  accept: uploadField.accept,
  multiple: uploadField.multiple,
  folder: uploadField.folder,
  snapshot: uploadField.snapshot,
  onUploaded: uploadField.apply,
})
const root = ref<HTMLElement | null>(null)
useUploadRowFocus(root, () => intake.queue.value.map((item) => `${item.id}:${item.status}`).join())
if (!session) useUnsavedGuard(() => intake.sending.value, () => uploadQuestion(t), { updateDrops: leavesContent })

function onFiles(files: File[]) {
  uploadNotice.value = ''
  intake.offer(files)
}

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
function problemOf({ id, item }: { id: string, item: MediaItem | null }): string | undefined {
  if (item === null) return absent.value.has(id) ? missingFieldText(t, [MEDIA_TARGET]) : t(trashed.value[id] === undefined ? 'field.media.notFound' : 'field.media.trashed')
  return refusals.value[id] ?? (altMissing(id) ? t('media.altMissing') : undefined)
}
const warnings = computed(() => Object.fromEntries(listed.value.flatMap((entry) => {
  const text = problemOf(entry)
  return text === undefined ? [] : [[entry.id, text]]
})))
const itemOf = (id: string) => meta.value[id] ?? null
function moveItem(from: number, to: number) {
  model.value = reorderShown(ids.value, listed.value.map((r) => r.id), from, to)
}

async function onConfirm(picked: string[]) {
  processingError.value = ''
  uploadNotice.value = ''
  const newIds = picked.filter((id) => !ids.value.includes(id))
  if (newIds.length && capabilities.has('listMedia')) {
    const found = new Map<string, MediaItem>()
    try {
      for (const item of await lookUpMedia(api, capabilities.route('listMedia'), newIds, props.locale)) found.set(item.id, item)
    } catch (e) {
      const failure = apiErrorDisplay(t, e, t('field.media.lookupFailed'))
      processingError.value = withOwnFix(failure, toApiError(e), t('field.media.lookupFailed.fix'))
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
    const next = [...new Set([...kept, ...picked])]
    if (max.value !== undefined && next.length > max.value && next.length > ids.value.length) {
      const room = Math.max(0, max.value - kept.length)
      model.value = [...kept, ...next.slice(kept.length, kept.length + room)]
      uploadNotice.value = fitNotice(t, lang.value, room, max.value, 'pick')
      return
    }
    model.value = next
  } else model.value = picked[0] ?? null
}
</script>

<template>
  <KestrelUiField :id="id" :label="name" :hint="hint" :error="error" :warning="warning" :required="required" :counter="counter" :counter-warning="!!limitWarning">
    <template #default="f">
      <div ref="root" class="field-media">
        <KestrelUiAlert v-if="processingError" variant="error"><KestrelUiMessageLines :text="processingError" /></KestrelUiAlert>
        <KestrelUiAlert v-else-if="intake.problem.value" variant="warning" data-test="media-intake-problem">{{ intake.problem.value }}</KestrelUiAlert>
        <KestrelUiAlert v-else-if="storedHint" variant="info">{{ storedHint }}</KestrelUiAlert>
        <KestrelUiAlert v-if="uploadNotice" variant="warning" data-test="media-upload-kept">{{ uploadNotice }}</KestrelUiAlert>
        <KestrelUiAlert v-if="trashedHint" variant="warning">{{ trashedHint }}</KestrelUiAlert>
        <KestrelUiAlert v-if="loadFailure" variant="warning">
          <KestrelUiMessageLines :text="loadFailure" />
          <template #actions><KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" data-test="media-reload" @click="reload">{{ t('common.retry') }}</KestrelUiButton></template>
        </KestrelUiAlert>
        <KestrelUiSortList
          v-if="multiple && !viewOnly"
          class="field-media__list"
          :items="sortItems"
          :label="name"
          :disabled="disabled"
          reorderable
          removable
          :warnings="Object.keys(warnings)"
          :warning-labels="warnings"
          :described-by="f['aria-describedby']"
          :invalid="!!error"
          @move="moveItem"
          @remove="removeId"
        >
          <template #lead="{ item }">
            <KestrelUiTooltip v-if="canCrop(itemOf(item.key))">
              <KestrelUiButton variant="icon" class="field-media__row-crop" :disabled="disabled" :aria-label="t('mediaCrop.openFor', { name: item.label })" @click="openCropFor(item.key)">
                <KestrelMediaThumb :path="itemOf(item.key)?.path ?? null" :version="itemOf(item.key) ?? undefined" class="field-media__row-thumb" :content-type="itemOf(item.key)?.contentType" :alt="''" />
                <span class="field-media__row-crop-mark"><KestrelUiIcon name="crop" :size="12" /></span>
              </KestrelUiButton>
              <template #content>{{ t('mediaCrop.openFor', { name: item.label }) }}</template>
            </KestrelUiTooltip>
            <KestrelMediaThumb v-else :path="itemOf(item.key)?.path ?? null" :version="itemOf(item.key) ?? undefined" class="field-media__row-thumb" :content-type="itemOf(item.key)?.contentType" :alt="''" />
          </template>
          <template #label="{ item }">
            <KestrelUiClipped class="field-media__filename" :text="item.label">{{ item.label }}</KestrelUiClipped>
          </template>
          <template #meta="{ item }">
            <span v-if="!itemOf(item.key) && trashed[item.key] !== undefined" class="field-media__trashed field-media__trashed--row">{{ t('field.media.trashed') }}</span>
          </template>
        </KestrelUiSortList>
        <KestrelFieldMediaSingleRow
          v-for="(r, index) in (multiple && !viewOnly ? [] : listed)" :key="r.id" :item="r.item" :name="name" :trashed-name="trashed[r.id]" :disabled="disabled" :readonly="viewOnly"
          :can-crop="canCrop(r.item)" :can-replace="canLibrary" :control-id="index === 0 ? f.id : undefined" :describedby="f['aria-describedby']" :invalid="!!error"
          @crop="r.item && openCrop(r.item)" @replace="pickerOpen = true" @remove="removeId(r.id)"
        />
        <KestrelUiTextInput v-if="viewOnly && !ids.length" :id="f.id" class="field-media__read" model-value="" readonly :aria-describedby="f['aria-describedby']" />
        <KestrelUiEmptyText v-else-if="!ids.length && !canLibrary && !canUpload" class="field-media__empty">{{ t('field.media.empty') }}</KestrelUiEmptyText>
        <KestrelFieldMediaDropzone
          v-else-if="!ids.length" :inert="disabled || undefined" :class="{ 'field-media__locked': disabled }" :name="name" :multiple="multiple" :accept="accept" :can-library="canLibrary" :can-upload="canUpload" :invalid="!!error" :warning="!!f.class"
          :control-id="f.id" :describedby="f['aria-describedby']" @library="pickerOpen = true" @files="onFiles"
        />
        <KestrelUiButton
          v-if="multiple && ids.length && !viewOnly && canLibrary"
          :id="f.id"
          type="button"
          variant="secondary"
          icon="plus"
          class="field-media__pick"
          :disabled="disabled"
          :aria-disabled="atLimit || undefined"
          :aria-label="name ? `${t('field.media.add')}, ${name}` : undefined"
          :aria-invalid="limit.over ? undefined : f['aria-invalid']"
          :aria-describedby="f['aria-describedby']"
          @click="pickerOpen = true"
        >
          {{ t('field.media.add') }}
        </KestrelUiButton>
        <KestrelUiLiveStatus :message="intake.notice.value" />
        <KestrelMediaUploadRow
          v-for="item in intake.queue.value" :key="item.id" class="field-media__upload" :item="item" :retryable="intake.canRetry(item)" :cancellable="intake.canCancel(item)" :dismissible="item.status === 'failed'" framed
          @retry="intake.retry" @cancel="intake.cancel" @dismiss="intake.dismiss"
        />
      </div>
      <KestrelMediaCropEditor v-if="cropItem" v-model:open="cropOpen" :item="cropItem" :sizes="openingSizes" @saved="onFramed" />
      <KestrelMediaPicker v-model:open="pickerOpen" :multiple="multiple" :accept="accept" :initial-folder="initialFolder" :initial-selected="ids" @confirm="onConfirm" />
      <KestrelMediaUploadDialog
        :open="intake.dialogOpen.value" :uploads="intake.pending.value" :folder="initialFolder ?? ''" :max-bytes="intake.maxUploadBytes.value" :refusal="intake.refusal.value" :types="intake.types.value"
        @confirm="intake.confirm" @update:open="intake.onDialogOpen"
      />
    </template>
  </KestrelUiField>
</template>

<style lang="scss" scoped>
@use '../../assets/scss/mixins';

.field-media { display: flex; flex-direction: column; gap: var(--k-space-4); align-items: flex-start; }
.field-media__list { align-self: stretch; }
.field-media__read { align-self: stretch; }
.field-media__upload { align-self: stretch; }
.field-media__pick { align-self: stretch; }
.field-media__locked { opacity: 0.5; }
.field-media__pick[aria-invalid='true'] {
  @include mixins.invalid-frame($focus: true);
}
.field-media__row-thumb { display: grid; place-items: center; width: 32px; height: 28px; object-fit: cover; }
.field-media__list :deep(.field-media__row-thumb svg) { width: var(--k-icon-md); height: var(--k-icon-md); }
.field-media__trashed {
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-warning-text);
}
.field-media__trashed--row { flex: none; padding-inline: var(--k-space-4); }
.field-media__list :deep(.field-media__filename) { max-width: none; font-size: var(--k-text-md); line-height: var(--k-leading-md); color: var(--k-text); }
.field-media__row-crop {
  position: relative;
  width: 32px;
  height: 28px;
  overflow: hidden;
  border-radius: var(--k-radius-sm);

  &:focus-visible { outline-offset: calc(-1 * var(--k-focus-width)); }
}
.field-media__row-crop-mark {
  position: absolute;
  inset-block-end: 0;
  inset-inline-end: 0;
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border-start-start-radius: var(--k-radius-sm);
  background: var(--k-bg-surface);
  color: var(--k-text);
}
.field-media__row-crop:disabled .field-media__row-crop-mark { color: var(--k-disabled-text); }
</style>
