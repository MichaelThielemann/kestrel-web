<script setup lang="ts">
import type { SingletonActionsEditor } from '../utils/editor-expose'
import { saveButtonState } from '../utils/save-button-state'
import { nothingToChoose } from '../utils/nothing-to-choose'
import { useSystemBarMenu } from '../composables/useSystemBarMenu'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(
  defineProps<{
    editor: SingletonActionsEditor | null
    part?: 'all' | 'primary' | 'secondary'
    primaryFirst?: boolean
  }>(),
  { part: 'all', primaryFirst: false },
)

const { t } = useT()
const saving = computed(() => props.editor?.saving ?? false)
const canSave = computed(() => props.editor?.canSave ?? false)
const canWrite = computed(() => props.editor?.canWrite ?? false)
const save = computed(() =>
  saveButtonState({
    saving: saving.value,
    dirty: props.editor?.dirty ?? false,
    canSave: canSave.value,
    neverSaved: false,
    notStored: props.editor?.notStored ?? false,
    gone: props.editor?.gone ?? false,
  }),
)
const statusProps = computed(() => ({
  dirty: props.editor?.dirty ?? false,
  behind: props.editor?.behind ?? false,
  saving: saving.value,
  workflow: props.editor?.workflow,
  status: props.editor?.savedStatus,
  savedAt: props.editor?.expectedUpdatedAt,
  absent: save.value.absent,
}))
const recreates = computed(() => props.editor?.gone === true && props.editor.canRecreate === true)
const isPhone = useIsPhone()
const blocks = computed(() =>
  props.primaryFirst
    ? (['save', 'history', 'status', 'menu'] as const)
    : (['status', 'history', 'save', 'menu'] as const),
)

const historyMenu = useSystemBarMenu(toRef(props, 'editor'))
</script>

<template>
  <div class="singleton-actions">
    <template v-for="block in blocks" :key="block">
      <template v-if="block === 'history'">
        <template v-if="canWrite && !isPhone && part !== 'primary'">
          <KestrelEditHistoryButtons
            :saving="saving"
            :can-undo="editor?.canUndo ?? false"
            :can-redo="editor?.canRedo ?? false"
            @undo="editor?.undo()"
            @redo="editor?.redo()"
          />
          <KestrelUiSeparator v-if="part === 'all'" />
        </template>
      </template>
      <template v-else-if="block === 'status'">
        <KestrelEditorStatus
          v-if="canWrite && part !== 'secondary' && editor?.workflow"
          class="singleton-actions__ampel"
          v-bind="statusProps"
        />
      </template>
      <template v-else-if="block === 'save'">
        <span v-if="canWrite && part !== 'secondary'" class="singleton-actions__save ui-help-pair">
          <KestrelUiSaveButton
            :state="save.state"
            :off="save.off"
            :label="recreates ? t('editor.conflictRecreate') : undefined"
            :reason="t('editor.noChangesToSave')"
            :saved-at="editor?.expectedUpdatedAt"
            :form="editor?.formId"
          />
          <KestrelEditorStatus v-if="!editor?.workflow" v-bind="statusProps" />
        </span>
      </template>
      <template v-else>
        <KestrelUiActionMenu
          v-if="canWrite && part !== 'secondary' && isPhone"
          :items="historyMenu.items.value"
          :disabled="nothingToChoose(historyMenu.items.value)"
          :label="t('editor.moreActions')"
          size="md"
          @select="historyMenu.select"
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
