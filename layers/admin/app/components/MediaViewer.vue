<script setup lang="ts">
import { beforeAccountLeave } from '../utils/account-state'
import { ref, computed, nextTick, onUnmounted, watch } from 'vue'
import type { MediaItem, Provenance, ProvenanceOrigin } from '#kestrel-admin/types/api'
import { PROVENANCE_ORIGINS, provenanceOrigin } from '../utils/provenance'
import { changedMetaFields, type MediaViewerSave } from '../utils/media-meta'
import { storedOriginsOf } from '../utils/text-origin'
import { canFrame, dimensionsLabel } from '../utils/media-crop'
import { folderOrigin, typeLabel } from '../utils/library'
import { failureText } from '#kestrel-admin/utils/api-failure'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useTextSuggestions, type SuggestionFocus } from '#kestrel-admin/composables/useTextSuggestions'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{ open: boolean; file: MediaItem | null; canSave: boolean; canDelete: boolean; trash?: boolean; busy?: boolean; error?: DisplayText | null }>()
const emit = defineEmits<{ 'update:open': [boolean]; save: [MediaViewerSave]; delete: []; framed: [MediaItem]; replaced: [MediaItem]; gone: [] }>()
const { t } = useT()
const { formatSize, formatDateTime } = useAdminFormat()
const { locales, primary } = useContentLocales()
const api = useAdminApi()
const capabilities = useCapabilities()
const { schema } = useSchema()
const replacedAt = ref<{ id: string, at: number } | null>(null)
const mediaUrl = computed(() => {
  const path = props.file?.path
  if (!path) return null
  return replacedAt.value?.id === props.file?.id ? `${path}?v=${replacedAt.value.at}` : path
})

const isImage = computed(() => props.file?.contentType.startsWith('image/') ?? false)
const isSvg = computed(() => props.file?.contentType === 'image/svg+xml')
const goneId = ref<string | null>(null)
const gone = computed(() => goneId.value !== null && goneId.value === props.file?.id)
const editable = computed(() => props.canSave && !gone.value)
const canCrop = computed(() => editable.value && capabilities.has('setMediaFraming') && canFrame(props.file))
const cropOpen = ref(false)
const errorBox = ref<HTMLElement | null>(null)
watch(() => props.error, (e) => { if (e) void nextTick(() => errorBox.value?.scrollIntoView?.({ block: 'nearest' })) })
watch(() => props.open, (o) => { if (!o) { cropOpen.value = false; replaceOpen.value = false; goneId.value = null } })
const replaceAvailable = computed(() => props.canSave && capabilities.has('replaceMedia'))
const canReplace = computed(() => replaceAvailable.value && !gone.value)
const replaceOpen = ref(false)
function onGone() {
  goneId.value = props.file?.id ?? null
  emit('gone')
}
function onReplaced(item: MediaItem) {
  replacedAt.value = { id: item.id, at: Date.now() }
  emit('replaced', item)
}
const ext = computed(() => (props.file ? typeLabel(props.file, t('media.typeFile')) : ''))
const uploaded = computed(() => {
  const c = props.file?.createdAt
  return c ? formatDateTime(c) : '—'
})
const updated = computed(() => {
  const { createdAt, updatedAt } = props.file ?? {}
  if (!updatedAt || !createdAt || updatedAt <= createdAt) return null
  const changed = formatDateTime(updatedAt)
  return changed === formatDateTime(createdAt) ? null : changed
})
const dimensions = computed(() => (props.file ? dimensionsLabel(props.file) : '—'))

const localeOptions = computed(() => locales.value.map((loc) => ({ label: loc.toUpperCase(), value: loc })))
const origin = ref<ProvenanceOrigin>('human')
const tool = ref('')
const model = ref('')
const fileOrigin = computed(() => provenanceOrigin(props.file?.provenance))
const selectableOrigins = computed<ProvenanceOrigin[]>(() => (fileOrigin.value === 'unknown' ? [...PROVENANCE_ORIGINS, 'unknown'] : PROVENANCE_ORIGINS))
const originOptions = computed(() => selectableOrigins.value.map((v) => ({ label: t(`media.provenance.${v}`), value: v })))
const fileTool = computed(() => props.file?.provenance?.tool ?? '')
const fileModel = computed(() => props.file?.provenance?.model ?? '')
const originModel = computed<string | null>({
  get: () => origin.value,
  set: (v) => { if (v === 'human' || v === 'ai' || v === 'mixed' || v === 'unknown') origin.value = v },
})
const provenanceDirty = computed(() => origin.value !== fileOrigin.value || tool.value !== fileTool.value || model.value !== fileModel.value)

const metaLocale = ref(primary.value)
const metaLoading = ref(false)
const metaError = ref('')

const loaded = ref<{ alt: string | null; title: string | null; description: string | null }>({ alt: null, title: null, description: null })
const storedOrigins = ref(storedOriginsOf({}))
const alt = ref('')
const title = ref('')
const description = ref('')
const metaFields = computed(() => changedMetaFields(loaded.value, { alt: alt.value, title: title.value, description: description.value }))
const metaDirty = computed(() => Object.keys(metaFields.value).length > 0)
const metaLocked = computed(() => metaLoading.value || metaError.value !== '')
const fieldsLocked = computed(() => metaLocked.value || props.busy === true)
const details = ref<HTMLElement | null>(null)
const FOCUS_SELECTORS = { request: '[data-test="suggest-request"]', confirm: '[data-test="suggest-confirm-go"]', cancel: '[data-test="suggest-cancel"]' } as const

function focusSuggest(target: SuggestionFocus, byEditor: boolean) {
  void nextTick(() => {
    const root = details.value
    if (!root) return
    const active = document.activeElement
    const inside = root.querySelector('[data-test="media-suggest"]')?.contains(active) ?? false
    const elsewhere = active instanceof HTMLElement && !inside && active.matches('input, textarea, select, button, a[href], [contenteditable]')
    if (!byEditor && elsewhere) return
    const el = root.querySelector<HTMLElement>(typeof target === 'string' ? FOCUS_SELECTORS[target] : `#media-viewer-${target.field}`)
    const reachable = el instanceof HTMLButtonElement && el.disabled ? root.querySelector<HTMLElement>('#media-suggest-refusal') : el
    reachable?.focus()
  })
}
const suggest = useTextSuggestions({
  file: () => props.file,
  locale: () => metaLocale.value,
  active: () => props.open && props.canSave && !gone.value && !metaLocked.value,
  recordable: () => schema.value?.mediaTextOrigin === true,
  loaded: () => loaded.value,
  stored: () => storedOrigins.value,
  texts: { alt, title, description },
  focus: focusSuggest,
})
const announcement = computed(() => (suggest.announcement ? t(`mediaSuggest.announce.${suggest.announcement}`) : ''))
const placeholderFor = (value: string | null) => (value == null && !metaLocked.value ? t('mediaViewer.notTranslated') : '')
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
      loaded.value = { alt: f.alt, title: f.title, description: f.description }
      storedOrigins.value = storedOriginsOf(f)
      alt.value = f.alt ?? ''; title.value = f.title ?? ''; description.value = f.description ?? ''
    }
    return
  }
  metaLoading.value = true
  metaError.value = ''
  loaded.value = { alt: null, title: null, description: null }
  storedOrigins.value = storedOriginsOf({})
  alt.value = ''; title.value = ''; description.value = ''
  try {
    const item = await api<MediaItem>(capabilities.route('getMedia', { id: f.id }), { query: { locale } })
    if (mine !== metaRequest) return
    loaded.value = { alt: item.alt, title: item.title, description: item.description }
    storedOrigins.value = storedOriginsOf(item)
    alt.value = item.alt ?? ''; title.value = item.title ?? ''; description.value = item.description ?? ''
  } catch (e) {
    if (mine !== metaRequest) return
    metaError.value = failureText(t, t('media.metaLoadFailed'), toApiError(e))
  } finally {
    if (mine === metaRequest) metaLoading.value = false
  }
}

let lastLoadedFor = ''

watch(() => props.open, (o) => {
  if (!o || !props.file) return
  origin.value = fileOrigin.value
  tool.value = fileTool.value
  model.value = fileModel.value
  metaLocale.value = primary.value
  lastLoadedFor = props.file.id
  void loadMeta(primary.value)
}, { immediate: true })

watch(metaLocale, (loc) => { if (props.open) void loadMeta(loc) })

const dirty = computed(() => provenanceDirty.value || metaDirty.value)
const saveStatus = computed(() => {
  if (!dirty.value) return null
  return props.busy
    ? { word: t('editorStatus.word.saving'), detail: t('editorStatus.detail.saving') }
    : { word: t('editorStatus.word.unsaved'), detail: t('editorStatus.detail.unsaved') }
})
const confirmDiscard = () => confirm(t('editor.discardConfirm'))

function unsavedText(): string {
  const lines: string[] = []
  const labels: Record<string, string> = { alt: t('mediaViewer.alt'), title: t('mediaViewer.titleLabel'), description: t('mediaViewer.descriptionLabel') }
  for (const [name, value] of Object.entries(metaFields.value)) lines.push(`${labels[name] ?? name}: ${value ?? ''}`)
  if (provenanceDirty.value) {
    lines.push(`${t('mediaViewer.originLabel')}: ${t(`media.provenance.${origin.value}`)}`)
    if (tool.value.trim()) lines.push(`${t('mediaViewer.tool')}: ${tool.value.trim()}`)
    if (model.value.trim()) lines.push(`${t('mediaViewer.model')}: ${model.value.trim()}`)
  }
  return lines.join('\n')
}
const stopReporting = beforeAccountLeave(() => Promise.resolve(props.open && dirty.value && props.file
  ? [{ kind: 'lost' as const, what: props.file.filename, text: unsavedText() }]
  : []))
onUnmounted(stopReporting)

function switchLocale(value: unknown) {
  if (typeof value !== 'string' || !value || value === metaLocale.value) return
  if (metaDirty.value && !confirmDiscard()) return
  metaLocale.value = value
}

function onOpenChange(value: boolean) {
  if (!value && dirty.value && !confirmDiscard()) return
  emit('update:open', value)
}

function save() {
  if (!dirty.value || props.busy || metaLoading.value) return
  const payload: MediaViewerSave = {}
  if (provenanceDirty.value) {
    const p: Provenance = { origin: origin.value }
    if (tool.value.trim()) p.tool = tool.value.trim()
    if (model.value.trim()) p.model = model.value.trim()
    payload.provenance = p
  }
  if (metaDirty.value) {
    payload.meta = { locale: metaLocale.value, fields: metaFields.value }
    if (schema.value?.mediaTextOrigin === true) {
      const origins = suggest.originsFor(metaFields.value)
      if (Object.keys(origins).length > 0) payload.meta.origins = origins
    }
  }
  emit('save', payload)
}
</script>

<template>
  <KestrelUiDialog :open="open" size="xl" :title="file?.filename ?? ''" :locked="busy" @update:open="onOpenChange">
    <KestrelUiAlert v-if="file && gone" variant="warning" class="media-viewer__gone" data-test="viewer-gone">{{ t('mediaReplace.gone') }}</KestrelUiAlert>
    <div v-if="file" class="media-viewer">
      <div class="media-viewer__preview">
        <img v-if="isImage && mediaUrl" :src="mediaUrl" :alt="file.alt ?? file.filename" :class="{ 'media-viewer__img--vector': isSvg }">
        <a v-else-if="mediaUrl" class="media-viewer__ext" :href="mediaUrl" target="_blank" rel="noopener noreferrer" :aria-label="t('mediaViewer.openPreview', { type: ext, name: file.filename })"><span>{{ ext }}</span><KestrelUiIcon name="external-link" :size="20" aria-hidden="true" /></a>
        <span v-else class="media-viewer__ext" aria-hidden="true"><KestrelUiIcon name="file-text" :size="32" /></span>
        <KestrelUiButton v-if="canReplace" size="sm" icon="upload" class="media-viewer__replace" :disabled="busy" data-test="viewer-replace" @click="replaceOpen = true">{{ t('mediaReplace.open') }}</KestrelUiButton>
        <KestrelUiButton v-if="canCrop" size="sm" icon="crop" class="media-viewer__crop" :disabled="busy" data-test="viewer-crop" @click="cropOpen = true">{{ t('mediaCrop.open') }}</KestrelUiButton>
      </div>
      <aside ref="details" class="media-viewer__details" tabindex="0" :aria-label="t('mediaViewer.detailsRegionLabel')">
        <dl class="media-viewer__info">
          <div><dt>{{ t('media.colType') }}</dt><dd>{{ ext }}</dd></div>
          <div><dt>{{ t('media.colSize') }}</dt><dd>{{ formatSize(file.size) }}</dd></div>
          <div><dt>{{ t('media.colDimensions') }}</dt><dd>{{ dimensions }}</dd></div>
          <div><dt>{{ t('mediaViewer.folder') }}</dt><dd>{{ folderOrigin(file.folder, t('media.topLevel')) }}</dd></div>
          <div><dt>{{ t('mediaViewer.uploaded') }}</dt><dd>{{ uploaded }}</dd></div>
          <div v-if="updated" data-test="viewer-updated"><dt>{{ t('mediaViewer.updated') }}</dt><dd>{{ updated }}</dd></div>
        </dl>
        <KestrelMediaUsageSection :file-id="file.id" :open="open" />

        <div class="media-viewer__meta">
          <div class="media-viewer__meta-head">
            <span class="media-viewer__meta-title">{{ t('mediaViewer.textsTitle') }}</span>
            <KestrelUiButtonGroup
              :model-value="metaLocale"
              :options="localeOptions"
              :disabled="metaLoading || busy"
              :aria-label="t('localeBar.groupLabel')"
              @update:model-value="switchLocale"
            />
          </div>
          <KestrelUiAlert v-if="metaError" variant="error"><KestrelUiMessageLines :text="metaError" /></KestrelUiAlert>
          <KestrelMediaSuggest
            v-if="suggest.available && !gone"
            :phase="suggest.phase"
            :failure="suggest.failure"
            :progress="suggest.progress"
            :stage="suggest.stage"
            :bytes="suggest.pendingBytes"
            :note="suggest.hasSuggestions"
            :refused="suggest.refused"
            :announcement="announcement"
            :disabled="busy"
            @request="suggest.request"
            @confirm="suggest.confirm"
            @cancel="suggest.cancel"
          />
          <KestrelUiField id="media-viewer-alt" :label="t('mediaViewer.alt')" :hint="isImage ? t('mediaViewer.altHint') : undefined">
            <template #aside><KestrelMediaTextOriginBadge :kind="suggest.originOf('alt')" /></template>
            <template #default="f">
              <KestrelUiTextInput v-model="alt" :placeholder="altPlaceholder" :disabled="fieldsLocked || !editable" v-bind="f" @keydown.enter="save" />
            </template>
          </KestrelUiField>
          <KestrelMediaSuggestOffer v-if="suggest.offers.alt" :field="t('mediaViewer.alt')" :text="suggest.offers.alt.text" @accept="suggest.accept('alt')" @dismiss="suggest.dismiss('alt')" />
          <KestrelUiField id="media-viewer-title" :label="t('mediaViewer.titleLabel')">
            <template #aside><KestrelMediaTextOriginBadge :kind="suggest.originOf('title')" /></template>
            <template #default="f">
              <KestrelUiTextInput v-model="title" :placeholder="titlePlaceholder" :disabled="fieldsLocked || !editable" v-bind="f" @keydown.enter="save" />
            </template>
          </KestrelUiField>
          <KestrelMediaSuggestOffer v-if="suggest.offers.title" :field="t('mediaViewer.titleLabel')" :text="suggest.offers.title.text" @accept="suggest.accept('title')" @dismiss="suggest.dismiss('title')" />
          <KestrelUiField id="media-viewer-description" :label="t('mediaViewer.descriptionLabel')">
            <template #aside><KestrelMediaTextOriginBadge :kind="suggest.originOf('description')" /></template>
            <template #default="f">
              <KestrelUiTextarea v-model="description" :placeholder="descriptionPlaceholder" :disabled="fieldsLocked || !editable" v-bind="f" />
            </template>
          </KestrelUiField>
          <KestrelMediaSuggestOffer v-if="suggest.offers.description" :field="t('mediaViewer.descriptionLabel')" :text="suggest.offers.description.text" @accept="suggest.accept('description')" @dismiss="suggest.dismiss('description')" />
        </div>

        <div class="media-viewer__provenance">
          <KestrelUiField :label="t('mediaViewer.originLabel')" :hint="t('mediaViewer.originHint')">
            <template #default="f">
              <KestrelUiSelect v-model="originModel" :options="originOptions" :disabled="busy || !editable" v-bind="f" />
            </template>
          </KestrelUiField>
          <KestrelUiField :label="t('mediaViewer.tool')" :hint="t('mediaViewer.toolHint')">
            <template #default="f">
              <KestrelUiTextInput v-model="tool" :disabled="busy || !editable" v-bind="f" @keydown.enter="save" />
            </template>
          </KestrelUiField>
          <KestrelUiField :label="t('mediaViewer.model')">
            <template #default="f">
              <KestrelUiTextInput v-model="model" :disabled="busy || !editable" v-bind="f" @keydown.enter="save" />
            </template>
          </KestrelUiField>
        </div>
        <div v-if="error" ref="errorBox"><KestrelUiAlert variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert></div>
      </aside>
    </div>
    <template v-if="file" #footer>
      <KestrelUiButton v-if="canDelete" variant="danger" icon="trash" class="media-viewer__delete" :disabled="busy || gone" @click="emit('delete')">{{ trash ? t('media.menu.trash') : t('common.delete') }}</KestrelUiButton>
      <span v-if="editable" class="media-viewer__status" role="status">
        <template v-if="saveStatus"><span class="media-viewer__status-dot" aria-hidden="true" /><span><strong>{{ saveStatus.word }}</strong><span class="media-viewer__status-detail">{{ saveStatus.detail }}</span></span></template>
      </span>
      <KestrelUiButton :disabled="busy" @click="onOpenChange(false)">{{ t('common.close') }}</KestrelUiButton>
      <KestrelUiButton v-if="editable" variant="primary" :loading="busy" :disabled="busy || !dirty || metaLoading" @click="save">{{ t('common.save') }}</KestrelUiButton>
    </template>
    <KestrelMediaReplaceDialog v-if="replaceAvailable" v-model:open="replaceOpen" :file="file" @replaced="onReplaced" @gone="onGone" />
    <KestrelMediaCropEditor v-if="canCrop" v-model:open="cropOpen" :item="file" @saved="(item) => emit('framed', item)" />
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.media-viewer__gone { margin-bottom: var(--k-space-8); }
.media-viewer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 22rem);
  grid-template-rows: minmax(0, 1fr);
  gap: var(--k-space-10);
  height: min(48rem, calc(100svh - 10rem));
  min-height: 0;
}
@media (max-width: 48rem) {
  .media-viewer {
    grid-template-columns: 1fr;
    grid-template-rows: auto;
    height: auto;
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
.media-viewer__preview img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.media-viewer__preview .media-viewer__img--vector { position: absolute; inset: 0; width: 100%; height: 100%; padding: var(--k-space-8); box-sizing: border-box; }
.media-viewer__crop { position: absolute; right: var(--k-space-6); bottom: var(--k-space-6); }
.media-viewer__replace { position: absolute; left: var(--k-space-6); bottom: var(--k-space-6); }
a.media-viewer__ext { display: inline-flex; align-items: center; gap: var(--k-space-6); }
.media-viewer__ext { padding: calc(var(--k-space-24) * 2); font-size: var(--k-text-xl); line-height: var(--k-leading-xl); font-weight: var(--k-weight-bold); color: var(--k-text-secondary); }
.media-viewer__details {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-10);
  min-width: 0;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding-inline-end: var(--k-space-4);

  &:focus-visible { outline: var(--k-focus-width) solid var(--k-focus-ring); outline-offset: calc(-1 * var(--k-focus-width)); }
}
.media-viewer__details > * { min-width: 0; }
.media-viewer__delete { margin-right: auto; white-space: nowrap; }
.media-viewer__status:empty { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; }
.media-viewer__status {
  display: flex;
  flex: 1 1 0;
  align-items: baseline;
  gap: var(--k-space-8);
  min-width: 0;
  padding-inline: var(--k-space-4);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  color: var(--k-text);
}
.media-viewer__status strong { font-weight: var(--k-weight-semibold); }
.media-viewer__status-detail { margin-inline-start: var(--k-space-8); color: var(--k-text-secondary); }
.media-viewer__status-dot {
  flex: none;
  inline-size: var(--k-space-8);
  block-size: var(--k-space-8);
  border-radius: var(--k-radius-full);
  background: var(--k-warning-icon);
}
.media-viewer__provenance,
.media-viewer__meta { display: flex; flex-direction: column; gap: var(--k-space-8); min-width: 0; }
.media-viewer__meta-head { display: flex; align-items: center; justify-content: space-between; gap: var(--k-space-6); min-width: 0; }
.media-viewer__meta-title { font-size: var(--k-text-md); line-height: var(--k-leading-md); font-weight: var(--k-weight-medium); color: var(--k-text-secondary); }
.media-viewer__info { display: flex; flex-direction: column; gap: var(--k-space-6); margin: 0; min-width: 0; }
.media-viewer__info > div { display: flex; justify-content: space-between; gap: var(--k-space-8); font-size: var(--k-text-md); line-height: var(--k-leading-md); min-width: 0; }
.media-viewer__info dt { flex: 0 0 auto; color: var(--k-text-secondary); }
.media-viewer__info dd { margin: 0; text-align: right; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
