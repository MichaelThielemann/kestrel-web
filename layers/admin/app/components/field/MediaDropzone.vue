<script setup lang="ts">
import { computed, ref } from 'vue'
import { mediaAcceptPatterns, type MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  name?: string
  multiple?: boolean
  accept?: MediaAccept
  canLibrary: boolean
  canUpload: boolean
  invalid?: boolean
  warning?: boolean
  controlId?: string
  describedby?: string
}>()
const emit = defineEmits<{ library: []; files: [File[]] }>()

const { t } = useT()
const over = ref(false)
const fileInput = ref<{ open: () => void } | null>(null)
const fileAccept = computed(() => mediaAcceptPatterns(props.accept)?.join(',') ?? undefined)
const labelOf = (key: string) => (props.name ? `${t(key)}, ${props.name}` : undefined)
const firstUpload = computed(() => !props.canLibrary)

function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes('Files') === true
}
function onDragOver(event: DragEvent) {
  if (!props.canUpload || !carriesFiles(event)) return
  event.preventDefault()
  over.value = true
}
function onDragLeave(event: DragEvent) {
  if (
    event.currentTarget instanceof Node &&
    event.relatedTarget instanceof Node &&
    event.currentTarget.contains(event.relatedTarget)
  )
    return
  over.value = false
}
function onDrop(event: DragEvent) {
  over.value = false
  if (!props.canUpload || !carriesFiles(event)) return
  event.preventDefault()
  emit('files', Array.from(event.dataTransfer?.files ?? []))
}
</script>

<template>
  <div
    class="field-media-zone"
    :class="{ 'is-drop-target': over, 'is-invalid': invalid, 'is-warning': warning }"
    data-test="media-dropzone"
    @dragenter="onDragOver"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <KestrelUiIcon name="image" :size="22" aria-hidden="true" />
    <p v-if="canUpload" class="field-media-zone__text">
      {{ multiple ? t('field.media.dropMany') : t('field.media.drop') }}
    </p>
    <div class="field-media-zone__actions">
      <KestrelUiButton
        v-if="canLibrary"
        :id="controlId"
        icon="folder"
        :aria-label="labelOf('field.media.library')"
        :aria-invalid="invalid ? 'true' : undefined"
        :aria-describedby="describedby"
        data-test="media-library-open"
        @click="emit('library')"
        >{{ t('field.media.library') }}</KestrelUiButton
      >
      <template v-if="canUpload">
        <KestrelUiFileInput
          ref="fileInput"
          :multiple="multiple"
          :accept="fileAccept"
          @select="(files) => emit('files', files)"
        />
        <KestrelUiButton
          :id="firstUpload ? controlId : undefined"
          icon="upload"
          :aria-label="labelOf('field.media.upload')"
          :aria-invalid="firstUpload && invalid ? 'true' : undefined"
          :aria-describedby="firstUpload ? describedby : undefined"
          data-test="media-upload-open"
          @click="fileInput?.open()"
          >{{ t('field.media.upload') }}</KestrelUiButton
        >
      </template>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../../assets/scss/mixins';

.field-media-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--k-space-8);
  align-self: stretch;
  padding: calc(var(--k-space-12) + var(--k-space-2)) var(--k-space-10);
  border: 2px dashed var(--k-border-strong);
  border-radius: var(--k-radius-md);
  background: var(--k-bg-surface);
  color: var(--k-text-secondary);
  text-align: center;
}
.field-media-zone.is-invalid {
  border-color: var(--k-danger);
}
.field-media-zone.is-warning {
  @include mixins.warning-frame($shadow: false);
}
.field-media-zone.is-drop-target {
  border-color: var(--k-accent);
  background: var(--k-accent-tint);
  color: var(--k-text);
}
.field-media-zone__text {
  margin: 0;
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
.field-media-zone__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--k-space-6);
}
</style>
