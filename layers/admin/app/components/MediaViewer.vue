<script setup lang="ts">
import { beforeAccountLeave } from '../utils/account-state'
import { ref, computed, nextTick, onUnmounted, useId, watch } from 'vue'
import type { MediaItem, Provenance, ProvenanceOrigin } from '#kestrel-admin/types/api'
import { PROVENANCE_ORIGINS, provenanceOrigin } from '../utils/provenance'
import {
  changedMetaFields,
  isMediaTextTooLong,
  MEDIA_TEXTS,
  mediaInputLines,
  metaOf,
  noMeta,
  versionUnknownText,
  type MediaViewerSave,
} from '../utils/media-meta'
import { storedOriginsOf } from '../utils/text-origin'
import { canFrame } from '../utils/media-crop'
import { originalSrc } from '../utils/media-src'
import { typeLabel } from '../utils/library'
import { saveButtonState } from '../utils/save-button-state'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { useTextSuggestions, type SuggestionFocus } from '#kestrel-admin/composables/useTextSuggestions'
import { useMoreBelow } from '#kestrel-admin/composables/useMoreBelow'
import { useToolFields } from '#kestrel-admin/composables/useToolFields'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { fileQuestion } from '../utils/questions'
import { leavesContent } from '../utils/route-update'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'

const props = defineProps<{
  open: boolean
  file: MediaItem | null
  canSave: boolean
  canDelete: boolean
  busy?: boolean
  error?: DisplayText | null
  errorTone?: 'warning' | null
  fileGone?: boolean
}>()
const emit = defineEmits<{
  'update:open': [boolean]
  save: [MediaViewerSave]
  delete: []
  framed: [MediaItem]
  replaced: [MediaItem]
  gone: []
}>()
const { t } = useT()
const { locales, primary } = useContentLocales()
const api = useAdminApi()
const capabilities = useCapabilities()
const { schema } = useSchema()
const { seesMediaField } = useSeenFields()
const seesTexts = computed(() => MEDIA_TEXTS.filter(seesMediaField))
const seesOrigin = computed(() => seesMediaField('provenance'))
const mediaUrl = computed(() => (props.file?.path ? originalSrc(props.file) : null))

const isImage = computed(() => props.file?.contentType.startsWith('image/') ?? false)
const isSvg = computed(() => props.file?.contentType === 'image/svg+xml')
const goneId = ref<string | null>(null)
const gone = computed(() => props.fileGone || (goneId.value !== null && goneId.value === props.file?.id))
const editable = computed(() => props.canSave && !gone.value)
const canCrop = computed(() => editable.value && capabilities.has('setMediaFraming') && canFrame(props.file))
const cropOpen = ref(false)
const errorBox = ref<HTMLElement | null>(null)
watch(
  () => props.error,
  (e) => {
    if (e) void nextTick(() => errorBox.value?.scrollIntoView?.({ block: 'nearest' }))
  },
)
watch(
  () => props.open,
  (o) => {
    if (!o) {
      cropOpen.value = false
      replaceOpen.value = false
      goneId.value = null
    }
  },
)
const replaceAvailable = computed(() => props.canSave && capabilities.has('replaceMedia'))
const canReplace = computed(() => replaceAvailable.value && !gone.value)
const replaceOpen = ref(false)
function onGone() {
  goneId.value = props.file?.id ?? null
  emit('gone')
}
const ext = computed(() => (props.file ? typeLabel(props.file, t('media.typeFile')) : ''))
const localeOptions = computed(() => locales.value.map((loc) => ({ label: loc.toUpperCase(), value: loc })))
const origin = ref<ProvenanceOrigin>('human')
const tool = ref('')
const model = ref('')
const fileOrigin = computed(() => provenanceOrigin(props.file?.provenance))
const selectableOrigins = computed<ProvenanceOrigin[]>(() =>
  fileOrigin.value === 'unknown' ? [...PROVENANCE_ORIGINS, 'unknown'] : PROVENANCE_ORIGINS,
)
const originOptions = computed(() =>
  selectableOrigins.value.map((v) => ({ label: t(`media.provenance.${v}`), value: v })),
)
const fileTool = computed(() => props.file?.provenance?.tool ?? '')
const fileModel = computed(() => props.file?.provenance?.model ?? '')
const {
  toolField,
  modelField,
  refused: toolRefused,
} = useToolFields(tool, model, () => ({ tool: fileTool.value, model: fileModel.value }))
const originModel = computed<string | null>({
  get: () => origin.value,
  set: (v) => {
    if (v === 'human' || v === 'ai' || v === 'mixed' || v === 'unknown') origin.value = v
  },
})
const provenanceDirty = computed(
  () => origin.value !== fileOrigin.value || tool.value !== fileTool.value || model.value !== fileModel.value,
)

const metaLocale = ref(primary.value)
const metaLoading = ref(false)
const metaError = ref<DisplayText>('')

const loaded = ref(noMeta())
const storedOrigins = ref(storedOriginsOf({}))
const alt = ref('')
const title = ref('')
const description = ref('')
const metaFields = computed(() =>
  changedMetaFields(loaded.value, { alt: alt.value, title: title.value, description: description.value }),
)
const metaDirty = computed(() => Object.keys(metaFields.value).length > 0)
const metaLocked = computed(() => metaLoading.value || metaError.value !== '')
const fieldsLocked = computed(() => metaLocked.value || props.busy === true || !props.canSave)
const versionUnknown = computed(() => editable.value && !metaLocked.value && !seesMediaField('updatedAt'))
const lockId = useId()
const textLock = computed(() =>
  versionUnknown.value ? { readonly: true, 'aria-describedby': lockId } : gone.value ? { readonly: true } : {},
)
const unsaved = (changed: boolean) => (gone.value && changed ? { 'data-unsaved': '' } : {})
const details = ref<HTMLElement | null>(null)
const detailsMore = useMoreBelow(details)
const FOCUS_SELECTORS = {
  request: '[data-test="suggest-request"]',
  confirm: '[data-test="suggest-confirm-go"]',
  cancel: '[data-test="suggest-cancel"]',
} as const

function focusSuggest(target: SuggestionFocus, byEditor: boolean) {
  void nextTick(() => {
    const root = details.value
    if (!root) return
    const active = document.activeElement
    const inside = root.querySelector('[data-test="media-suggest"]')?.contains(active) ?? false
    const elsewhere =
      active instanceof HTMLElement &&
      !inside &&
      active.matches('input, textarea, select, button, a[href], [contenteditable]')
    if (!byEditor && elsewhere) return
    const el = root.querySelector<HTMLElement>(
      typeof target === 'string' ? FOCUS_SELECTORS[target] : `#media-viewer-${target.field}`,
    )
    const reachable =
      el instanceof HTMLButtonElement && el.disabled ? root.querySelector<HTMLElement>('#media-suggest-refusal') : el
    reachable?.focus()
  })
}
const suggest = useTextSuggestions({
  file: () => props.file,
  locale: () => metaLocale.value,
  active: () =>
    props.open &&
    editable.value &&
    seesTexts.value.length === MEDIA_TEXTS.length &&
    !versionUnknown.value &&
    !metaLocked.value,
  recordable: () => schema.value?.mediaTextOrigin === true,
  loaded: () => loaded.value,
  stored: () => storedOrigins.value,
  texts: { alt, title, description },
  focus: focusSuggest,
})
function onReplaced(item: MediaItem) {
  suggest.outdate(item.size)
  emit('replaced', item)
}
const announcement = computed(() => (suggest.announcement ? t(`mediaSuggest.announce.${suggest.announcement}`) : ''))
const inBaseLanguage = computed(() => metaLocale.value === primary.value)
const placeholderFor = (value: string | null) =>
  value == null && !metaLocked.value && !inBaseLanguage.value ? t('mediaViewer.notTranslated') : ''
const altMissing = computed(() => isImage.value && inBaseLanguage.value && !metaLocked.value && alt.value.trim() === '')
const altPlaceholder = computed(() => placeholderFor(loaded.value.alt))
const titlePlaceholder = computed(() => placeholderFor(loaded.value.title))
const descriptionPlaceholder = computed(() => placeholderFor(loaded.value.description))

let metaRequest = 0

async function loadMeta(locale: string) {
  const mine = ++metaRequest
  const f = props.file
  const fromFile = f !== null && locale === primary.value && f.id === lastLoadedFor
  if (!f || fromFile || !capabilities.has('getMedia')) {
    metaLoading.value = false
    metaError.value = ''
    if (fromFile) {
      loaded.value = metaOf(f)
      storedOrigins.value = storedOriginsOf(f)
      alt.value = f.alt ?? ''
      title.value = f.title ?? ''
      description.value = f.description ?? ''
    }
    return
  }
  metaLoading.value = true
  metaError.value = ''
  loaded.value = noMeta()
  storedOrigins.value = storedOriginsOf({})
  alt.value = ''
  title.value = ''
  description.value = ''
  try {
    const item = await api<MediaItem>(capabilities.route('getMedia', { id: f.id }), { query: { locale } })
    if (mine !== metaRequest) return
    loaded.value = metaOf(item)
    storedOrigins.value = storedOriginsOf(item)
    alt.value = item.alt ?? ''
    title.value = item.title ?? ''
    description.value = item.description ?? ''
  } catch (e) {
    if (mine !== metaRequest) return
    metaError.value = apiErrorDisplay(t, e, t('media.metaLoadFailed'))
  } finally {
    if (mine === metaRequest) metaLoading.value = false
  }
}

let lastLoadedFor = ''

watch(
  () => props.open,
  (o) => {
    if (!o || !props.file) return
    origin.value = fileOrigin.value
    tool.value = fileTool.value
    model.value = fileModel.value
    metaLocale.value = primary.value
    lastLoadedFor = props.file.id
    void loadMeta(primary.value)
  },
  { immediate: true },
)

watch(metaLocale, (loc) => {
  if (props.open) void loadMeta(loc)
})

const dirty = computed(() => provenanceDirty.value || metaDirty.value)
const tooLong = computed(() => Object.values(metaFields.value).some((text) => isMediaTextTooLong(text ?? '')))
const saveState = computed(() =>
  saveButtonState({
    saving: props.busy === true && dirty.value,
    dirty: dirty.value,
    canSave: dirty.value && !metaLoading.value && !tooLong.value,
    neverSaved: false,
    notStored: metaLocked.value,
    gone: gone.value,
  }),
)
const announced = computed(() =>
  !dirty.value ? '' : t(props.busy ? 'editorStatus.detail.saving' : 'editorStatus.detail.unsaved'),
)
const ask = useConfirmQuestion()
const fileLoss = () => fileQuestion(t, props.file?.filename ?? '', gone.value)
const confirmDiscard = () => ask(fileLoss())

const typedProvenance = (): Provenance => ({
  origin: origin.value,
  ...(tool.value === '' ? {} : { tool: tool.value }),
  ...(model.value === '' ? {} : { model: model.value }),
})
const unsavedText = () =>
  mediaInputLines(t, {
    texts: metaFields.value,
    ...(provenanceDirty.value ? { provenance: typedProvenance() } : {}),
  }).join('\n')
const stopReporting = beforeAccountLeave(() =>
  Promise.resolve(
    props.open && dirty.value && props.file
      ? [{ kind: 'lost' as const, what: props.file.filename, text: unsavedText() }]
      : [],
  ),
)
onUnmounted(stopReporting)
useUnsavedGuard(() => props.open && dirty.value, fileLoss, {
  updateDrops: leavesContent,
  saving: () => props.busy === true,
})

async function switchLocale(value: unknown) {
  if (typeof value !== 'string' || !value || value === metaLocale.value) return
  if (metaDirty.value && !(await confirmDiscard())) return
  metaLocale.value = value
}

async function onOpenChange(value: boolean) {
  if (!value && dirty.value && !(await confirmDiscard())) return
  emit('update:open', value)
}

function save() {
  if (!dirty.value || props.busy || metaLoading.value || gone.value || tooLong.value || toolRefused()) return
  const payload: MediaViewerSave = {}
  if (provenanceDirty.value) payload.provenance = typedProvenance()
  if (metaDirty.value) {
    payload.meta = { locale: metaLocale.value, fields: metaFields.value, base: { ...loaded.value } }
    if (schema.value?.mediaTextOrigin === true) {
      const origins = suggest.originsFor(metaFields.value)
      if (Object.keys(origins).length > 0) payload.meta.origins = origins
    }
  }
  emit('save', payload)
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    size="xl"
    fill
    :title="file?.filename ?? ''"
    :title-file="file?.filename"
    :locked="busy"
    @update:open="onOpenChange"
  >
    <div v-if="file" class="media-viewer__frame">
      <KestrelUiAlert v-if="gone" variant="warning" data-test="viewer-gone"
        ><KestrelUiMessageLines :text="error || t('mediaReplace.gone')"
      /></KestrelUiAlert>
      <div class="media-viewer">
        <div class="media-viewer__preview">
          <img
            v-if="isImage && mediaUrl"
            :src="mediaUrl"
            :alt="file.alt ?? file.filename"
            :class="{ 'media-viewer__img--vector': isSvg }"
          />
          <a
            v-else-if="mediaUrl"
            class="media-viewer__ext"
            :href="mediaUrl"
            target="_blank"
            rel="noopener noreferrer"
            :aria-label="t('mediaViewer.openPreview', { type: ext, name: file.filename })"
            ><span>{{ ext }}</span
            ><KestrelUiIcon name="external-link" :size="20" aria-hidden="true"
          /></a>
          <span v-else class="media-viewer__ext" aria-hidden="true"><KestrelUiIcon name="file-text" :size="32" /></span>
          <div v-if="canReplace || canCrop" class="media-viewer__tools">
            <KestrelUiButton
              v-if="canReplace"
              size="sm"
              icon="upload"
              class="media-viewer__replace"
              :disabled="busy"
              data-test="viewer-replace"
              @click="replaceOpen = true"
              >{{ t('mediaReplace.open') }}</KestrelUiButton
            >
            <KestrelUiButton
              v-if="canCrop"
              size="sm"
              icon="crop"
              class="media-viewer__crop"
              :disabled="busy"
              data-test="viewer-crop"
              @click="cropOpen = true"
              >{{ t('mediaCrop.open') }}</KestrelUiButton
            >
          </div>
        </div>
        <aside
          ref="details"
          class="media-viewer__details"
          :data-more="detailsMore || undefined"
          tabindex="0"
          :aria-label="t('mediaViewer.detailsRegionLabel')"
        >
          <KestrelMediaViewerFacts :file="file" />
          <KestrelMediaUsageSection :file-id="file.id" :open="open" />

          <div v-if="seesTexts.length" class="media-viewer__meta">
            <div class="media-viewer__meta-head">
              <span class="media-viewer__meta-title">{{ t('mediaViewer.textsTitle') }}</span>
              <KestrelUiButtonGroup
                :model-value="metaLocale"
                :options="localeOptions"
                :disabled="metaLoading || busy || gone"
                :aria-label="t('localeBar.groupLabel')"
                @update:model-value="switchLocale"
              />
            </div>
            <KestrelUiAlert v-if="metaError" variant="error"
              ><KestrelUiMessageLines :text="metaError"
            /></KestrelUiAlert>
            <KestrelMediaVersionLocked
              v-if="versionUnknown"
              :id="lockId"
              :reason="versionUnknownText(t)"
              data-test="media-texts-locked"
            />
            <KestrelMediaSuggest
              v-if="suggest.available && !gone && !versionUnknown"
              :phase="suggest.phase"
              :failure="suggest.failure"
              :progress="suggest.progress"
              :stage="suggest.stage"
              :bytes="suggest.pendingBytes"
              :note="suggest.hasSuggestions"
              :outdated="suggest.outdated"
              :refused="suggest.refused"
              :announcement="announcement"
              :disabled="busy"
              @request="suggest.request"
              @confirm="suggest.confirm"
              @cancel="suggest.cancel"
            />
            <KestrelMediaAltField
              v-if="seesTexts.includes('alt')"
              id="media-viewer-alt"
              v-model="alt"
              :is-image="isImage"
              :missing="altMissing"
              :origin="suggest.originOf('alt')"
              :disabled="fieldsLocked"
              :placeholder="altPlaceholder"
              v-bind="{ ...textLock, ...unsaved('alt' in metaFields) }"
              @submit="save"
            />
            <KestrelMediaSuggestOffer
              v-if="suggest.offers.alt"
              :field="t('mediaViewer.alt')"
              :text="suggest.offers.alt.text"
              @accept="suggest.accept('alt')"
              @dismiss="suggest.dismiss('alt')"
            />
            <KestrelMediaTextField
              v-if="seesTexts.includes('title')"
              id="media-viewer-title"
              :label="t('mediaViewer.titleLabel')"
              :origin="suggest.originOf('title')"
              :text="title"
              :cleanable="{
                value: title,
                disabled: fieldsLocked,
                write: (value: string) => {
                  title = value
                },
              }"
            >
              <template #default="f">
                <KestrelUiTextInput
                  v-model="title"
                  :placeholder="titlePlaceholder"
                  :disabled="fieldsLocked"
                  v-bind="{ ...f, ...textLock, ...unsaved('title' in metaFields) }"
                  @keydown.enter="save"
                />
              </template>
            </KestrelMediaTextField>
            <KestrelMediaSuggestOffer
              v-if="suggest.offers.title"
              :field="t('mediaViewer.titleLabel')"
              :text="suggest.offers.title.text"
              @accept="suggest.accept('title')"
              @dismiss="suggest.dismiss('title')"
            />
            <KestrelMediaTextField
              v-if="seesTexts.includes('description')"
              id="media-viewer-description"
              :label="t('mediaViewer.descriptionLabel')"
              :origin="suggest.originOf('description')"
              :text="description"
              :cleanable="{
                value: description,
                multiline: true,
                disabled: fieldsLocked,
                write: (value: string) => {
                  description = value
                },
              }"
            >
              <template #default="f">
                <KestrelUiTextarea
                  v-model="description"
                  :placeholder="descriptionPlaceholder"
                  :disabled="fieldsLocked"
                  v-bind="{ ...f, ...textLock, ...unsaved('description' in metaFields) }"
                />
              </template>
            </KestrelMediaTextField>
            <KestrelMediaSuggestOffer
              v-if="suggest.offers.description"
              :field="t('mediaViewer.descriptionLabel')"
              :text="suggest.offers.description.text"
              @accept="suggest.accept('description')"
              @dismiss="suggest.dismiss('description')"
            />
          </div>

          <div v-if="seesOrigin" class="media-viewer__provenance">
            <KestrelUiField :label="t('mediaViewer.originLabel')" :hint="t('mediaViewer.originHint')">
              <template #default="f">
                <KestrelUiSelect
                  v-model="originModel"
                  :options="originOptions"
                  :disabled="busy || !editable"
                  v-bind="f"
                />
              </template>
            </KestrelUiField>
            <KestrelMediaToolField
              ref="toolField"
              v-model="tool"
              kind="tool"
              :held="fileTool"
              :disabled="busy || !canSave"
              :readonly="gone"
              v-bind="unsaved(tool !== fileTool)"
              @submit="save"
            />
            <KestrelMediaToolField
              ref="modelField"
              v-model="model"
              kind="model"
              :held="fileModel"
              :disabled="busy || !canSave"
              :readonly="gone"
              v-bind="unsaved(model !== fileModel)"
              @submit="save"
            />
          </div>
          <div v-if="error && !gone" ref="errorBox">
            <KestrelUiAlert :variant="errorTone ?? 'error'"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
          </div>
        </aside>
      </div>
    </div>
    <template v-if="file" #footer>
      <KestrelUiButton
        v-if="canDelete"
        variant="danger"
        icon="trash"
        class="media-viewer__delete"
        :disabled="busy || gone"
        @click="emit('delete')"
        >{{ t('common.delete') }}</KestrelUiButton
      >
      <span v-if="editable" class="media-viewer__status"><KestrelUiLiveStatus :message="announced" /></span>
      <KestrelUiDialogCancel
        :alone="!editable"
        :label="t('common.close')"
        :disabled="busy"
        @cancel="onOpenChange(false)"
      />
      <KestrelUiSaveButton
        v-if="editable"
        type="button"
        :state="saveState.state"
        :off="busy || saveState.off"
        :reason="t(tooLong ? 'input.textTooLong' : 'editor.noChangesToSave')"
        @press="save"
      />
    </template>
    <KestrelMediaReplaceDialog
      v-if="replaceAvailable"
      v-model:open="replaceOpen"
      :file="file"
      @replaced="onReplaced"
      @changed="(item) => emit('replaced', item)"
      @gone="onGone"
    />
    <KestrelMediaCropEditor
      v-if="canCrop"
      v-model:open="cropOpen"
      :item="file"
      @saved="(item) => emit('framed', item)"
    />
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
@use '../assets/scss/scroll-fade' as fade;

.media-viewer__frame {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
  height: min(48rem, calc(100svh - 10rem));
}
.media-viewer {
  display: grid;
  flex: 1 1 auto;
  grid-template-columns: minmax(0, 1fr) minmax(0, 22rem);
  grid-template-rows: minmax(0, 1fr);
  gap: var(--k-space-10);
  min-height: 0;
}
@media (max-width: 48rem) {
  .media-viewer__frame {
    height: auto;
  }
  .media-viewer {
    grid-template-columns: 1fr;
    grid-template-rows: auto;
  }
  .media-viewer__preview {
    max-height: 40svh;
  }
  .media-viewer__preview img {
    max-height: 40svh;
  }
  .media-viewer__details {
    overflow-y: visible;
  }
}
.media-viewer__preview {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 16rem;
  overflow: hidden;
  background: var(--k-bg-canvas);
  border: 1px solid var(--k-border);
  border-radius: var(--k-radius-md);
}
.media-viewer__preview img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.media-viewer__preview .media-viewer__img--vector {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  padding: var(--k-space-8);
  box-sizing: border-box;
}
.media-viewer__tools {
  position: absolute;
  inset-inline: var(--k-space-6);
  inset-block-end: var(--k-space-6);
  display: flex;
  flex-wrap: wrap;
  gap: var(--k-space-6);
}
.media-viewer__crop {
  margin-inline-start: auto;
}
a.media-viewer__ext {
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-6);
}
.media-viewer__ext {
  padding: calc(var(--k-space-24) * 2);
  font-size: var(--k-text-xl);
  line-height: var(--k-leading-xl);
  font-weight: var(--k-weight-bold);
  color: var(--k-text-secondary);
}
.media-viewer__details {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-10);
  min-width: 0;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding-inline: var(--k-space-4);
  margin-inline: calc(-1 * var(--k-space-4));
  padding-block-end: var(--k-space-4);
  margin-block-end: calc(-1 * var(--k-space-4));

  &:focus-visible {
    outline: var(--k-focus-width) solid var(--k-focus-ring);
    outline-offset: calc(-1 * var(--k-focus-width));
  }
  @include fade.scroll-fade(var(--k-space-10), var(--k-space-4));
}
.media-viewer__details > * {
  min-width: 0;
}
.media-viewer__delete {
  white-space: nowrap;
}
@media (min-width: 40.0625rem) {
  .media-viewer__delete {
    margin-inline-end: auto;
  }
}
.media-viewer__status {
  flex: 1 1 0;
}
@media (max-width: 40rem) {
  .media-viewer__status {
    display: contents;
  }
}
.media-viewer__provenance,
.media-viewer__meta {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
  min-width: 0;
}
.media-viewer__meta-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--k-space-6);
  min-width: 0;
}
.media-viewer__meta-title {
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  font-weight: var(--k-weight-semibold);
  color: var(--k-text-secondary);
}
</style>
