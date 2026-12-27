<script setup lang="ts">
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { inputQuestion } from '../utils/questions'
import { leavesContent } from '../utils/route-update'
import { computed, onUnmounted, ref, watch } from 'vue'
import type { Provenance, ProvenanceOrigin } from '#kestrel-admin/types/api'
import type { FolderRename, PendingUpload } from '../utils/dnd'
import type { UploadRefusal } from '../composables/useMediaIntake'
import { folderOrigin } from '../utils/library'
import { PROVENANCE_ORIGINS } from '../utils/provenance'
import { exceedsUploadLimit } from '../utils/upload-limit'
import { exceedsPixelLimit, imageDimensions, pixelRefusal, type ImageDimensions } from '../utils/pixel-limit'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { useToolFields } from '#kestrel-admin/composables/useToolFields'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{
  open: boolean
  uploads: PendingUpload[]
  renamedFolders?: FolderRename[]
  existingFolders?: string[]
  folder: string
  maxBytes?: number | null
  maxPixels?: number | null
  busy?: boolean
  error?: DisplayText | null
  tone?: 'warning'
  refusal?: UploadRefusal | null
  types?: string
}>()
const emit = defineEmits<{ confirm: [Provenance]; 'update:open': [boolean] }>()

const { t } = useT()
const { formatSize, lang } = useAdminFormat()
const { seesMediaField } = useSeenFields()

const origin = ref<ProvenanceOrigin>('human')
const tool = ref('')
const model = ref('')
watch(
  () => props.open,
  (o) => {
    if (o) {
      origin.value = 'human'
      tool.value = ''
      model.value = ''
    }
  },
)

const sizes = ref(new Map<File, ImageDimensions | null>())
let alive = true
onUnmounted(() => {
  alive = false
})
const reading = ref(false)
watch(
  () => [props.uploads, props.maxPixels] as const,
  async ([uploads, maxPixels]) => {
    if (maxPixels === null || maxPixels === undefined) return
    reading.value = true
    const read = await Promise.all(uploads.map(async (u) => [u.file, await imageDimensions(u.file)] as const))
    if (!alive || uploads !== props.uploads) return
    sizes.value = new Map(read)
    reading.value = false
  },
  { immediate: true },
)

const rows = computed(() =>
  props.uploads.map((u) => {
    const large = exceedsUploadLimit(u.file.size, props.maxBytes ?? null)
    const size = sizes.value.get(u.file) ?? null
    const pixels =
      !large && exceedsPixelLimit(size, props.maxPixels ?? null)
        ? pixelRefusal(t, lang.value, size, props.maxPixels ?? 0)
        : undefined
    const tooLarge = large || pixels !== undefined
    return {
      upload: u,
      tooLarge,
      meta:
        u.folder === props.folder
          ? formatSize(u.file.size)
          : `${formatSize(u.file.size)} · ${folderOrigin(u.folder, t('media.topLevel'))}`,
      message:
        pixels?.message ??
        (large
          ? t('media.upload.tooLargeShort', { size: formatSize(u.file.size), limit: formatSize(props.maxBytes ?? 0) })
          : undefined),
    }
  }),
)
const sendable = computed(() => rows.value.filter((r) => !r.tooLarge).length)
const confirmLabel = computed(() => {
  if (reading.value) return t('media.upload.checking')
  if (sendable.value === 0) return t('media.upload.confirmNone')
  return sendable.value === 1 ? t('media.upload.confirmOne') : t('media.upload.confirmCount', { n: sendable.value })
})
const description = computed(() => {
  const folder = folderOrigin(props.folder, t('media.topLevel'))
  if (reading.value) return t('media.upload.checkingDesc', { folder })
  const sending =
    sendable.value === 0
      ? t('media.upload.nothingToSend')
      : sendable.value === 1
        ? t('media.upload.descOne', { folder })
        : t('media.upload.descCount', { n: sendable.value, folder })
  const skipped = rows.value.length - sendable.value
  const refused = props.refusal?.names.length ?? 0
  const parts = [sending]
  if (skipped) parts.push(skipped === 1 ? t('media.upload.skippedOne') : t('media.upload.skippedCount', { n: skipped }))
  if (refused) parts.push(refused === 1 ? t('media.upload.refusedOne') : t('media.upload.refusedCount', { n: refused }))
  return parts.join(' ')
})

const RENAMES_SHOWN = 5
const renames = computed(() => props.renamedFolders ?? [])
const renameLines = computed(() =>
  renames.value.slice(0, RENAMES_SHOWN).map((r) => {
    if (!r.merged) return t('media.upload.folderRenamedItem', { from: r.from, to: r.to })
    if (r.from !== r.to) return t('media.upload.folderRenamedMerged', { from: r.from, to: r.to })
    const others = renames.value.filter((o) => o.to === r.to && o.from !== r.to).map((o) => o.from)
    return t('media.upload.folderMergedInto', { name: r.to, others: others.join(', ') })
  }),
)
const renamesHidden = computed(() => Math.max(0, renames.value.length - RENAMES_SHOWN))

const existingLines = computed(() =>
  (props.existingFolders ?? []).slice(0, RENAMES_SHOWN).map((path) =>
    t('media.upload.folderExisting', {
      name: path.slice(path.lastIndexOf('/') + 1),
      path: folderOrigin(path, t('media.topLevel')),
    }),
  ),
)
const existingHidden = computed(() => Math.max(0, (props.existingFolders?.length ?? 0) - RENAMES_SHOWN))

const originOptions = computed(() => PROVENANCE_ORIGINS.map((v) => ({ label: t(`media.provenance.${v}`), value: v })))
const originModel = computed<string | null>({
  get: () => origin.value,
  set: (v) => {
    if (v === 'human' || v === 'ai' || v === 'mixed') origin.value = v
  },
})

const { toolField, modelField, refused: toolRefused } = useToolFields(tool, model)

function confirm() {
  const made = origin.value !== 'human'
  if (made && toolRefused()) return
  const p: Provenance = { origin: origin.value }
  if (made && tool.value !== '') p.tool = tool.value
  if (made && model.value !== '') p.model = model.value
  emit('confirm', p)
}

useUnsavedInput(() => props.open && props.uploads.length > 0, { guard: true, updateDrops: leavesContent })

const ask = useConfirmQuestion()
async function close(): Promise<void> {
  if (`${tool.value}${model.value}` !== '' && !(await ask(inputQuestion(t)))) return
  emit('update:open', false)
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    nested
    :title="t('media.upload.title')"
    :description="description"
    :locked="busy"
    @update:open="(v) => (v ? emit('update:open', v) : close())"
  >
    <div v-if="renames.length" class="media-upload__renamed">
      <p>{{ t('media.upload.foldersRenamed') }}</p>
      <KestrelUiRowList plain>
        <li v-for="line in renameLines" :key="line">{{ line }}</li>
        <li v-if="renamesHidden">{{ t('media.upload.foldersRenamedMore', { n: renamesHidden }) }}</li>
      </KestrelUiRowList>
    </div>
    <KestrelUiRowList
      v-if="existingLines.length"
      plain
      class="media-upload__existing"
      data-test="upload-existing-folders"
    >
      <li v-for="line in existingLines" :key="line">{{ line }}</li>
      <li v-if="existingHidden">{{ t('media.upload.foldersRenamedMore', { n: existingHidden }) }}</li>
    </KestrelUiRowList>
    <KestrelUiAlert v-if="error" :variant="tone ?? 'error'" class="media-upload__error"
      ><KestrelUiMessageLines :text="error"
    /></KestrelUiAlert>
    <KestrelMediaUploadRefused v-if="refusal" inline :refusal="refusal" :types="types ?? ''" />
    <KestrelUiRowList
      class="media-upload__list"
      tabindex="0"
      :aria-label="t('media.upload.title')"
      :aria-busy="reading"
    >
      <li v-for="(row, i) in rows" :key="i">
        <KestrelUiProgressRow
          :title="row.upload.file.name"
          :meta="row.meta"
          :message="row.message"
          :tone="row.tooLarge ? 'muted' : 'default'"
          :status="row.tooLarge ? { text: t('media.upload.skipped'), icon: 'minus', tone: 'muted' } : undefined"
        />
      </li>
    </KestrelUiRowList>
    <KestrelUiField
      v-if="seesMediaField('provenance')"
      :label="t('mediaViewer.originLabel')"
      :hint="t('media.upload.originHint')"
    >
      <template #default="f">
        <KestrelUiSelect v-model="originModel" :options="originOptions" v-bind="f" />
      </template>
    </KestrelUiField>
    <template v-if="origin !== 'human'">
      <KestrelMediaToolField ref="toolField" v-model="tool" kind="tool" />
      <KestrelMediaToolField ref="modelField" v-model="model" kind="model" />
    </template>
    <template #footer>
      <KestrelUiDialogCancel :disabled="busy" @cancel="close" />
      <KestrelUiButton
        variant="primary"
        :disabled="busy || (!reading && !sendable)"
        :loading="reading || busy"
        @click="confirm"
        >{{ confirmLabel }}</KestrelUiButton
      >
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.media-upload__existing,
.media-upload__renamed {
  margin: 0 0 var(--k-space-8);
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  overflow-wrap: anywhere;

  p {
    margin: 0;
  }
}

.media-upload__renamed p {
  margin-block-end: var(--k-space-4);
}

.ui-alert.media-upload__error {
  margin-block-end: var(--k-space-8);
}

.media-upload__list {
  margin-block-end: var(--k-space-8);
  max-height: 14rem;
  overflow: auto;
  border-block: var(--k-line) solid var(--k-border);
}
</style>
