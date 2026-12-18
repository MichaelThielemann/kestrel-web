<script setup lang="ts">
import type { EditorExpose } from '../utils/editor-expose'
import type { MenuItem } from './ui/Menu.vue'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(defineProps<{
  editor: EditorExpose | null
  formId?: string
}>(), { formId: 'singleton-editor' })

const { t } = useT()
const NO_CHANGES_ID = 'singleton-editor-no-changes'
const saving = computed(() => props.editor?.saving ?? false)
const canSave = computed(() => props.editor?.canSave ?? false)
const canWrite = computed(() => props.editor?.canWrite ?? false)
const isPhone = useIsPhone()

const historyItems = computed<MenuItem[]>(() => [
  { label: t('history.undo'), value: 'undo', disabled: saving.value || !props.editor?.canUndo },
  { label: t('history.redo'), value: 'redo', disabled: saving.value || !props.editor?.canRedo },
])

function onHistorySelect(value: string) {
  if (value === 'undo') props.editor?.undo()
  else if (value === 'redo') props.editor?.redo()
}
</script>

<template>
  <div class="singleton-actions">
    <KestrelUiActionMenu
      v-if="canWrite && isPhone"
      :items="historyItems"
      :label="t('editor.moreActions')"
      trigger-class="ui-button--icon ui-button--icon-sm"
      @select="onHistorySelect"
    ><KestrelUiIcon name="more-horizontal" :size="15" /></KestrelUiActionMenu>
    <KestrelEditHistoryButtons v-else-if="canWrite" :saving="saving" :can-undo="editor?.canUndo ?? false" :can-redo="editor?.canRedo ?? false" @undo="editor?.undo()" @redo="editor?.redo()" />
    <span v-if="canWrite" class="singleton-actions__sep" aria-hidden="true" />
    <KestrelEditorStatus class="singleton-actions__ampel" :dirty="editor?.dirty ?? false" :saving="saving" :workflow="editor?.workflow" :status="editor?.savedStatus" />
    <template v-if="canWrite">
      <KestrelUiButton
        type="submit"
        :form="formId"
        variant="primary"
        size="sm"
        icon="check"
        :loading="saving"
        :disabled="!canSave"
        :title="canSave ? undefined : t('editor.noChangesToSave')"
        :aria-describedby="canSave ? undefined : NO_CHANGES_ID"
      >{{ editor?.gone && editor.canRecreate ? t('editor.conflictRecreate') : t('common.save') }}</KestrelUiButton>
      <span :id="NO_CHANGES_ID" class="singleton-actions__hint">{{ t('editor.noChangesToSave') }}</span>
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .singleton-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-6) var(--k-space-4);

    &__sep {
      width: var(--k-line);
      height: 20px;
      margin-inline: var(--k-space-2);
      background: var(--k-border);
    }
    &__ampel {
      margin-inline-end: var(--k-space-4);
      white-space: nowrap;
    }
    &__hint {
      @include mixins.sr-only;
    }
  }
}
</style>
