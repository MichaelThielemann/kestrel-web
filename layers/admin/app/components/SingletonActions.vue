<script setup lang="ts">
import type { SingletonActionsEditor } from '../utils/editor-expose'
import { saveButtonState } from '../utils/save-button-state'
import type { MenuItem } from './ui/Menu.vue'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(defineProps<{
  editor: SingletonActionsEditor | null
  part?: 'all' | 'primary' | 'secondary'
  primaryFirst?: boolean
}>(), { part: 'all', primaryFirst: false })

const { t } = useT()
const saving = computed(() => props.editor?.saving ?? false)
const canSave = computed(() => props.editor?.canSave ?? false)
const canWrite = computed(() => props.editor?.canWrite ?? false)
const save = computed(() => saveButtonState({ saving: saving.value, dirty: props.editor?.dirty ?? false, canSave: canSave.value, neverSaved: false, notStored: props.editor?.notStored ?? false, gone: props.editor?.gone ?? false }))
const recreates = computed(() => props.editor?.gone === true && props.editor.canRecreate === true)
const isPhone = useIsPhone()
const blocks = computed(() => (props.primaryFirst
  ? ['save', 'history', 'status', 'menu'] as const
  : ['status', 'history', 'save', 'menu'] as const))

const historyItems = computed<MenuItem[]>(() => [
  { label: t('history.undo'), value: 'undo', icon: 'undo' as const, disabled: saving.value || !props.editor?.canUndo },
  { label: t('history.redo'), value: 'redo', icon: 'redo' as const, disabled: saving.value || !props.editor?.canRedo },
])

function onHistorySelect(value: string) {
  if (value === 'undo') props.editor?.undo()
  else if (value === 'redo') props.editor?.redo()
}
</script>

<template>
  <div class="singleton-actions">
    <template v-for="block in blocks" :key="block">
      <template v-if="block === 'history'">
        <template v-if="canWrite && !isPhone && part !== 'primary'">
          <KestrelEditHistoryButtons :saving="saving" :can-undo="editor?.canUndo ?? false" :can-redo="editor?.canRedo ?? false" @undo="editor?.undo()" @redo="editor?.redo()" />
          <KestrelUiSeparator v-if="part === 'all'" />
        </template>
      </template>
      <template v-else-if="block === 'status'">
        <KestrelEditorStatus v-if="canWrite && part !== 'secondary'" class="singleton-actions__ampel" :dirty="editor?.dirty ?? false" :behind="editor?.behind ?? false" :saving="saving" :workflow="editor?.workflow" :status="editor?.savedStatus" :saved-at="editor?.expectedUpdatedAt" :absent="save.absent" />
      </template>
      <template v-else-if="block === 'save'">
        <KestrelUiSaveButton
          v-if="canWrite && part !== 'secondary'"
          :state="save.state"
          :off="save.off"
          :label="recreates ? t('editor.conflictRecreate') : undefined"
          :reason="t('editor.noChangesToSave')"
          :saved-at="editor?.expectedUpdatedAt"
          :form="editor?.formId"
        />
      </template>
      <template v-else>
        <KestrelUiActionMenu
          v-if="canWrite && part !== 'secondary' && isPhone"
          :items="historyItems"
          :label="t('editor.moreActions')"
          size="md"
          @select="onHistorySelect"
        />
      </template>
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .singleton-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    --ui-bar-gap: var(--k-space-4);
    gap: var(--k-space-6) var(--ui-bar-gap);

    &__ampel {
      margin-inline-end: var(--k-space-4);
      white-space: nowrap;
    }
  }
}
</style>
