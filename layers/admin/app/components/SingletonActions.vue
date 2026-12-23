<script setup lang="ts">
import type { SingletonActionsEditor } from '../utils/editor-expose'
import type { MenuItem } from './ui/Menu.vue'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(defineProps<{
  editor: SingletonActionsEditor | null
  part?: 'all' | 'primary' | 'secondary'
  present?: readonly string[]
  presenceEnabled?: boolean
  primaryFirst?: boolean
}>(), { part: 'all', present: () => [], presenceEnabled: false, primaryFirst: false })

const { t } = useT()
const NO_CHANGES_ID = 'singleton-editor-no-changes'
const saving = computed(() => props.editor?.saving ?? false)
const canSave = computed(() => props.editor?.canSave ?? false)
const canWrite = computed(() => props.editor?.canWrite ?? false)
const isPhone = useIsPhone()
const blocks = computed(() => (props.primaryFirst
  ? ['save', 'history', 'presence', 'status', 'menu'] as const
  : ['history', 'presence', 'status', 'save', 'menu'] as const))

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
    <template v-for="block in blocks" :key="block">
      <template v-if="block === 'history'">
        <template v-if="canWrite && !isPhone && part !== 'primary'">
          <KestrelEditHistoryButtons :saving="saving" :can-undo="editor?.canUndo ?? false" :can-redo="editor?.canRedo ?? false" @undo="editor?.undo()" @redo="editor?.redo()" />
          <KestrelUiSeparator v-if="part === 'all'" />
        </template>
      </template>
      <template v-else-if="block === 'presence'">
        <KestrelPresenceStatus v-if="part !== 'secondary'" :names="present" :enabled="presenceEnabled" />
      </template>
      <template v-else-if="block === 'status'">
        <KestrelEditorStatus v-if="canWrite && part !== 'secondary'" class="singleton-actions__ampel" steady compact :reserve-date="part === 'primary'" :dirty="editor?.dirty ?? false" :behind="editor?.behind ?? false" :saving="saving" :workflow="editor?.workflow" :status="editor?.savedStatus" :saved-at="editor?.expectedUpdatedAt" />
      </template>
      <template v-else-if="block === 'save'">
        <template v-if="canWrite && part !== 'secondary'">
          <KestrelUiDisabledHint :reason="canSave ? undefined : t('editor.noChangesToSave')">
            <KestrelUiButton
              type="submit"
              :form="editor?.formId"
              variant="primary"
              size="md"
              icon="save"
              :loading="saving"
              :disabled="!canSave"
              :aria-describedby="canSave ? undefined : NO_CHANGES_ID"
            >{{ editor?.gone && editor.canRecreate ? t('editor.conflictRecreate') : t('common.save') }}</KestrelUiButton>
          </KestrelUiDisabledHint>
          <span :id="NO_CHANGES_ID" class="singleton-actions__hint">{{ t('editor.noChangesToSave') }}</span>
        </template>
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
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .singleton-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    --ui-bar-gap: var(--k-space-4);
    gap: var(--k-space-6) var(--ui-bar-gap);

    @media (min-width: 23.75rem) {
      &:has(.presence-slot) {
        flex: 1 1 auto;
        flex-wrap: nowrap;
        min-width: 0;
      }
    }

    .ui-button--md:not(.ui-button--icon) {
      gap: var(--k-space-6);
      padding-inline: var(--k-space-8);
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
