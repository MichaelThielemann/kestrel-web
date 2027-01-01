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
import { useMediaSizeHint } from '#kestrel-admin/composables/useMediaSizeHint'
import { useMediaSettle } from '#kestrel-admin/composables/useMediaSettle'
import { canFrame } from '#kestrel-admin/utils/media-crop'
import { apiErrorDisplay, withOwnFix } from '#kestrel-admin/utils/api-failure'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { useMediaCapabilities } from '#kestrel-admin/composables/useMediaCapabilities'
import { searchTrash } from '#kestrel-admin/composables/useMediaTrash'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { reorderShown } from '#kestrel-admin/utils/reorder'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import { editorFormContextKey, fieldScopeKey } from '../../utils/editor-form-context'
import { rowPathKey } from '../../utils/row-memory'
import { useFieldNotices } from '#kestrel-admin/composables/useFieldNotices'
import { pickedEntries, uploadedEntries, type FieldNotice } from '../../utils/uploaded-entries'
import { useMediaFileProblems } from '#kestrel-admin/composables/useMediaFileProblems'
import { useMediaFieldUpload } from '#kestrel-admin/composables/useMediaFieldUpload'
import type { UploadField } from '#kestrel-admin/composables/useFieldUploads'
import { useUploadRowFocus } from '#kestrel-admin/composables/useUploadRowFocus'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { uploadQuestion } from '../../utils/questions'
import { leavesContent } from '../../utils/route-update'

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
const openedWith = ref<string[]>([])
let openedNote: FieldNotice | null = null
let confirms = 0
const uploaded = new Set<string>()

const ids = computed<string[]>(() => {
  const v = model.value
  if (multiple.value) return Array.isArray(v) ? v : []
  return typeof v === 'string' && v ? [v] : []
})

const meta = ref<Record<string, MediaItem | null>>({})
const pending = ref<ReadonlySet<string>>(new Set())
const trashed = ref<Record<string, string>>({})
const absent = ref<ReadonlySet<string>>(new Set())
const processingError = ref<DisplayText>('')
const loadFailure = ref<DisplayText | null>(null)

function removeId(id: string) {
  if (multiple.value) model.value = (Array.isArray(model.value) ? model.value : []).filter((x) => x !== id)
  else {
    model.value = null
    notices.clear()
  }
}

async function resolve(missing: string[]) {
  if (!missing.length) return
  loadFailure.value = null
  for (const id of missing) meta.value[id] = null
  if (!capabilities.has('listMedia')) return
  pending.value = new Set([...pending.value, ...missing])
  try {
    for (const item of await lookUpMedia(api, capabilities.route('listMedia'), missing, props.locale))
      meta.value[item.id] = item
    const unresolved = missing.filter((id) => !meta.value[id])
    const { found, whole } = await searchTrash(api, capabilities, unresolved)
    for (const [id, filename] of found) trashed.value[id] = filename
    if (whole && seesEveryFile.value)
      absent.value = new Set([...absent.value, ...unresolved.filter((id) => !found.has(id))])
  } catch (e) {
    meta.value = Object.fromEntries(
      Object.entries(meta.value).filter(([id, item]) => item !== null || !missing.includes(id)),
    )
    loadFailure.value = apiErrorDisplay(t, e, t('field.media.loadFailed'))
  } finally {
    pending.value = new Set([...pending.value].filter((id) => !missing.includes(id)))
  }
}

const reload = () => resolve(ids.value.filter((id) => !(id in meta.value)))

watch(ids, (list) => resolve(list.filter((id) => !(id in meta.value))), { immediate: true })

function reresolve(changed: readonly string[]) {
  const held = ids.value.filter((id) => changed.includes(id))
  if (!held.length) return
  const keep = <T,>(record: Record<string, T>) =>
    Object.fromEntries(Object.entries(record).filter(([id]) => !held.includes(id)))
  meta.value = keep(meta.value)
  trashed.value = keep(trashed.value)
  absent.value = new Set([...absent.value].filter((id) => !held.includes(id)))
  return resolve(held)
}
onMediaRemoved(reresolve)
onMediaChanged(({ restored }) => reresolve(restored))

const resolved = computed(() => ids.value.map((id) => ({ id, item: meta.value[id] ?? null })))
const viewOnly = useViewOnly()
const { noteFor, ownSizes, cropSizes } = useMediaSizeHint(
  () => props.field,
  () => resolved.value.map((r) => r.item),
  (id) => {
    void refresh(id)
  },
)
const sizeWarning = computed(() => (multiple.value ? undefined : noteFor(resolved.value[0]?.item ?? null)))
const canLibrary = computed(() => capabilities.has('listMediaFolders'))
const canUpload = computed(() => capabilities.has('uploadMedia'))
const max = computed(() => entryLimits(props.field).max)
const limit = computed(() => limitState(ids.value.length, max.value))
const atLimit = computed(() => limit.value.full || limit.value.over)
const counter = computed(() => {
  if (!multiple.value || viewOnly.value) return undefined
  if (max.value !== undefined)
    return t(`field.media.count_of_${pluralRule(lang.value, max.value)}`, { n: ids.value.length, max: max.value })
  if (!ids.value.length) return undefined
  return t(`field.media.count_${pluralRule(lang.value, ids.value.length)}`, { n: ids.value.length })
})
const limitNote = computed(() => {
  if (!multiple.value || viewOnly.value || max.value === undefined) return undefined
  return limit.value.full
    ? t(`field.media.limit_reached_${pluralRule(lang.value, max.value)}`, { count: max.value })
    : undefined
})
const { typeWarning, missingWarning, marks, refusedWhole, problemOf } = useMediaFileProblems({
  files: resolved,
  pending,
  absent,
  trashed,
  accept: () => accept.value,
  multiple: () => multiple.value,
  viewOnly: () => viewOnly.value,
  error: () => props.error,
})
const warning = computed(
  () =>
    (limit.value.over ? props.gap : undefined) ??
    typeWarning.value ??
    missingWarning.value ??
    props.gap ??
    sizeWarning.value,
)
const tooFew = computed(() => !limit.value.over && !!props.gap && warning.value === props.gap)
const addable = computed(() => multiple.value && !!ids.value.length && !viewOnly.value && canLibrary.value)
const listed = computed(() =>
  loadFailure.value !== null
    ? resolved.value.filter((r) => r.item !== null || trashed.value[r.id] !== undefined)
    : resolved.value,
)

async function refresh(id: string) {
  if (!ids.value.includes(id) || !capabilities.has('listMedia')) return
  try {
    const page = await api<ListPage<MediaItem>>(capabilities.route('listMedia'), {
      query: { ids: id, locale: props.locale },
    })
    const item = page.items.find((found) => found.id === id)
    if (item && ids.value.includes(id)) meta.value[id] = item
  } catch {
    return
  }
}
useMediaSettle(
  () => resolved.value.map((r) => r.item),
  (id) => {
    void refresh(id)
  },
)
const storedHint = computed(() =>
  resolved.value.some((r) => r.item !== null && !isInsertable(r.item)) ? t('field.media.storedProcessing') : '',
)
const trashedHint = computed(() =>
  resolved.value.some((r) => r.item === null && trashed.value[r.id] !== undefined) ? t('field.media.trashedHint') : '',
)

const initialFolder = computed(() =>
  resolved.value.length ? commonFolder(resolved.value.map((r) => r.item?.folder ?? '')) : undefined,
)

const uploadField: UploadField = {
  name: () => props.name,
  accept: () => accept.value,
  multiple: () => multiple.value,
  max: () => max.value,
  folder: () => initialFolder.value ?? '',
  snapshot: () => JSON.stringify(model.value ?? null),
  apply(items, unchanged) {
    processingError.value = ''
    for (const item of items) {
      meta.value[item.id] = item
      uploaded.add(item.id)
    }
    const result = uploadedEntries(
      t,
      lang.value,
      ids.value,
      items.map((item) => item.id),
      { multiple: multiple.value, max: max.value, unchanged },
    )
    if (result.value !== undefined) model.value = result.value
    if (result.notice !== undefined) uploadNote.value = result.notice
  },
}
const uploads = inject(editorFormContextKey, null)?.uploads
const address =
  props.fieldKey === undefined
    ? null
    : `${inject(rowPathKey, null) ?? inject(fieldScopeKey, null) ?? ''}/${props.fieldKey}`
const session = uploads && address !== null ? uploads.session(address, uploadField) : null
const notices = useFieldNotices(() => ids.value, session?.left.value ?? null)
const { upload: uploadNote, pick: pickNote, text: noticeText } = notices
if (session) {
  session.left.value = null
  onBeforeUnmount(session.attach(uploadField))
}
const intake =
  session?.intake ??
  useMediaFieldUpload({
    accept: uploadField.accept,
    multiple: uploadField.multiple,
    folder: uploadField.folder,
    snapshot: uploadField.snapshot,
    onUploaded: uploadField.apply,
  })
const root = ref<HTMLElement | null>(null)
useUploadRowFocus(root, () => intake.queue.value.map((item) => `${item.id}:${item.status}`).join())
if (!session)
  useUnsavedGuard(
    () => intake.sending.value,
    () => uploadQuestion(t),
    { updateDrops: leavesContent },
  )

function onFiles(files: File[]) {
  notices.clear()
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

const nameOf = (id: string, item: MediaItem | null) =>
  item?.filename ?? trashed.value[id] ?? t(pending.value.has(id) ? 'common.loading' : 'field.media.notFound')

const sortItems = computed(() => listed.value.map((r) => ({ key: r.id, label: nameOf(r.id, r.item) })))
const warnings = computed(() =>
  Object.fromEntries(
    listed.value.flatMap((entry) => {
      const text = [problemOf(entry), noteFor(entry.item)].filter(Boolean).join('\n')
      return text ? [[entry.id, text]] : []
    }),
  ),
)
const itemOf = (id: string) => meta.value[id] ?? null
function moveItem(from: number, to: number) {
  model.value = reorderShown(
    ids.value,
    listed.value.map((r) => r.id),
    from,
    to,
  )
}

function openPicker() {
  openedWith.value = [...ids.value]
  openedNote = uploadNote.value
  pickerOpen.value = true
}

async function onConfirm(picked: string[]) {
  const opened = openedWith.value
  const seen = openedNote
  const round = ++confirms
  const superseded = () => !multiple.value && round !== confirms
  processingError.value = ''
  const newIds = picked.filter((id) => !opened.includes(id) && !ids.value.includes(id))
  if (newIds.length && capabilities.has('listMedia')) {
    const found = new Map<string, MediaItem>()
    try {
      for (const item of await lookUpMedia(api, capabilities.route('listMedia'), newIds, props.locale))
        found.set(item.id, item)
    } catch (e) {
      if (superseded()) return
      const failure = apiErrorDisplay(t, e, t('field.media.lookupFailed'))
      processingError.value = withOwnFix(failure, toApiError(e), t('field.media.lookupFailed.fix'))
      return
    }
    if (superseded()) return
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
  const [displaced] = ids.value.filter((id) => uploaded.has(id) && !opened.includes(id))
  const result = pickedEntries(t, lang.value, ids.value, opened, picked, {
    multiple: multiple.value,
    max: max.value,
  })
  model.value = result.value
  if (!multiple.value && uploadNote.value === seen) uploadNote.value = null
  pickNote.value =
    !multiple.value && displaced !== undefined && displaced !== result.value
      ? { text: t('field.media.pickReplacedUpload'), files: [displaced] }
      : (result.notice ?? null)
}
</script>

<template>
  <KestrelUiField
    :id="id"
    :label="name"
    :hint="hint"
    :error="error"
    :warning="warning"
    :required="required"
    :counter="counter"
    :counter-warning="multiple && limit.over"
    :note="limitNote"
  >
    <template #default="f">
      <div ref="root" class="field-media" :aria-busy="pending.size > 0 || undefined">
        <KestrelUiAlert v-if="processingError" variant="error"
          ><KestrelUiMessageLines :text="processingError"
        /></KestrelUiAlert>
        <KestrelUiAlert v-else-if="intake.problem.value" variant="warning" data-test="media-intake-problem">{{
          intake.problem.value
        }}</KestrelUiAlert>
        <KestrelUiAlert v-else-if="storedHint" variant="info">{{ storedHint }}</KestrelUiAlert>
        <KestrelUiAlert v-if="noticeText" variant="warning" data-test="media-upload-kept"
          ><KestrelUiMessageLines :text="noticeText"
        /></KestrelUiAlert>
        <KestrelUiAlert v-if="trashedHint" variant="warning">{{ trashedHint }}</KestrelUiAlert>
        <KestrelUiAlert v-if="loadFailure" variant="warning">
          <KestrelUiMessageLines :text="loadFailure" />
          <template #actions
            ><KestrelUiButton
              type="button"
              variant="secondary"
              size="sm"
              icon="rotate-cw"
              data-test="media-reload"
              @click="reload"
              >{{ t('common.retry') }}</KestrelUiButton
            ></template
          >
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
          :marks="marks"
          :described-by="f['aria-describedby']"
          :invalid="!!error"
          :framed="refusedWhole && !addable"
          @move="moveItem"
          @remove="removeId"
        >
          <template #lead="{ item }">
            <KestrelUiTooltip v-if="canCrop(itemOf(item.key))">
              <KestrelUiButton
                variant="icon"
                class="field-media__row-crop"
                :disabled="disabled"
                :aria-label="t('mediaCrop.openFor', { name: item.label })"
                @click="openCropFor(item.key)"
              >
                <KestrelMediaThumb
                  :path="itemOf(item.key)?.path ?? null"
                  :version="itemOf(item.key) ?? undefined"
                  class="field-media__row-thumb"
                  :content-type="itemOf(item.key)?.contentType"
                  :alt="''"
                />
                <span class="field-media__row-crop-mark"><KestrelUiIcon name="crop" :size="12" /></span>
              </KestrelUiButton>
              <template #content>{{ t('mediaCrop.openFor', { name: item.label }) }}</template>
            </KestrelUiTooltip>
            <KestrelMediaThumb
              v-else
              :path="itemOf(item.key)?.path ?? null"
              :version="itemOf(item.key) ?? undefined"
              class="field-media__row-thumb"
              :content-type="itemOf(item.key)?.contentType"
              :alt="''"
            />
          </template>
          <template #label="{ item }">
            <KestrelUiClipped class="field-media__filename" :text="item.label">{{ item.label }}</KestrelUiClipped>
          </template>
          <template #meta="{ item }">
            <span
              v-if="!itemOf(item.key) && trashed[item.key] !== undefined"
              class="field-media__trashed field-media__trashed--row"
              >{{ t('field.media.trashed') }}</span
            >
          </template>
        </KestrelUiSortList>
        <KestrelFieldMediaSingleRow
          v-for="(r, index) in multiple && !viewOnly ? [] : listed"
          :key="r.id"
          :item="r.item"
          :name="name"
          :trashed-name="trashed[r.id]"
          :pending="pending.has(r.id)"
          :disabled="disabled"
          :readonly="viewOnly"
          :can-crop="canCrop(r.item)"
          :can-replace="canLibrary"
          :control-id="index === 0 ? f.id : undefined"
          :describedby="f['aria-describedby']"
          :invalid="!!error"
          :warning="!!f.class"
          @crop="r.item && openCrop(r.item)"
          @replace="openPicker"
          @remove="removeId(r.id)"
        />
        <KestrelUiTextInput
          v-if="viewOnly && !ids.length"
          :id="f.id"
          class="field-media__read"
          model-value=""
          readonly
          :aria-describedby="f['aria-describedby']"
        />
        <KestrelUiEmptyText v-else-if="!ids.length && !canLibrary && !canUpload" class="field-media__empty">{{
          t('field.media.empty')
        }}</KestrelUiEmptyText>
        <KestrelFieldMediaDropzone
          v-else-if="!ids.length"
          :inert="disabled || undefined"
          :class="{ 'field-media__locked': disabled }"
          :name="name"
          :multiple="multiple"
          :accept="accept"
          :can-library="canLibrary"
          :can-upload="canUpload"
          :invalid="!!error"
          :warning="!!f.class"
          :control-id="f.id"
          :describedby="f['aria-describedby']"
          @library="openPicker"
          @files="onFiles"
        />
        <KestrelUiButton
          v-if="addable"
          :id="f.id"
          type="button"
          variant="secondary"
          icon="plus"
          class="field-media__pick"
          :class="tooFew ? f.class : undefined"
          :disabled="disabled"
          :aria-disabled="atLimit || undefined"
          :aria-label="name ? `${t('field.media.add')}, ${name}` : undefined"
          :aria-invalid="refusedWhole && !limit.over ? f['aria-invalid'] : undefined"
          :aria-describedby="f['aria-describedby']"
          @click="openPicker"
        >
          {{ t('field.media.add') }}
        </KestrelUiButton>
        <KestrelUiLiveStatus :message="intake.notice.value" />
        <KestrelMediaUploadRow
          v-for="item in intake.queue.value"
          :key="item.id"
          class="field-media__upload"
          :item="item"
          :retryable="intake.canRetry(item)"
          :cancellable="intake.canCancel(item)"
          :dismissible="item.status === 'failed'"
          framed
          @retry="intake.retry"
          @cancel="intake.cancel"
          @dismiss="intake.dismiss"
        />
      </div>
      <KestrelMediaCropEditor
        v-if="cropItem"
        v-model:open="cropOpen"
        :item="cropItem"
        :sizes="cropSizes"
        :first="ownSizes"
        @saved="onFramed"
      />
      <KestrelMediaPicker
        v-model:open="pickerOpen"
        :multiple="multiple"
        :accept="accept"
        :initial-folder="initialFolder"
        :initial-selected="openedWith"
        @confirm="onConfirm"
      />
      <KestrelMediaUploadDialog
        :open="intake.dialogOpen.value"
        :uploads="intake.pending.value"
        :folder="initialFolder ?? ''"
        :max-bytes="intake.maxUploadBytes.value"
        :refusal="intake.refusal.value"
        :types="intake.types.value"
        @confirm="intake.confirm"
        @update:open="intake.onDialogOpen"
      />
    </template>
  </KestrelUiField>
</template>

<style lang="scss" scoped>
@use '../../assets/scss/mixins';

.field-media {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
  align-items: flex-start;
}
.field-media__list {
  align-self: stretch;
}
.field-media__read {
  align-self: stretch;
}
.field-media__upload {
  align-self: stretch;
}
.field-media__pick {
  align-self: stretch;
}
.field-media__locked {
  opacity: 0.5;
}
.field-media__pick[aria-invalid='true'] {
  @include mixins.invalid-frame($focus: true);
}
.field-media__pick.is-warning {
  @include mixins.warning-frame;
}
.field-media__row-thumb {
  display: grid;
  place-items: center;
  width: 32px;
  height: 28px;
  object-fit: cover;
}
.field-media__list :deep(.field-media__row-thumb svg) {
  width: var(--k-icon-md);
  height: var(--k-icon-md);
}
.field-media__trashed {
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-warning-text);
}
.field-media__trashed--row {
  flex: none;
  padding-inline: var(--k-space-4);
}
.field-media__list :deep(.field-media__filename) {
  max-width: none;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  color: var(--k-text);
}
.field-media__row-crop {
  position: relative;
  width: 32px;
  height: 28px;
  overflow: hidden;
  border-radius: var(--k-radius-sm);

  &:focus-visible {
    outline-offset: calc(-1 * var(--k-focus-width));
  }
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
.field-media__row-crop:disabled .field-media__row-crop-mark {
  color: var(--k-disabled-text);
}
</style>
