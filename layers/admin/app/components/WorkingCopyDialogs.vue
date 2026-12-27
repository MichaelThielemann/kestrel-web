<script setup lang="ts">
import type { SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import type { SaveConflict } from '../utils/save-conflict'
import type { WorkingCopyState } from '../utils/working-copy'
import type { WorkflowDialogRequest } from '../utils/workflow-transitions'

defineProps<{
  discardOpen: boolean
  state: WorkingCopyState
  dirty: boolean
  step: WorkflowDialogRequest | null
  name?: string
  loadAsked: boolean
  loadConflict: SaveConflict | null
  loadValues: Record<string, unknown>
  loadBaseUnknown: boolean
  fields: Record<string, SerializedField>
  blocksField: string
  workflow?: Workflow
  hasRevisions: boolean
}>()
const emit = defineEmits<{
  discard: []
  keep: []
  step: [answer: 'run' | 'without' | 'cancel']
  drop: [yes: boolean]
  resolve: [fields: string[], blocks: string[]]
  takeCopy: []
  closeLoad: []
}>()
</script>

<template>
  <KestrelWorkingCopyDiscardDialog
    :open="discardOpen"
    :busy="state.discarding"
    :error="state.discardError"
    :dirty="dirty"
    :offline="!state.live"
    @confirm="emit('discard')"
    @cancel="emit('keep')"
  />
  <KestrelWorkflowDialog
    :request="step"
    :name="name"
    :busy="false"
    :dirty="dirty"
    @run="emit('step', 'run')"
    @without-input="emit('step', 'without')"
    @cancel="emit('step', 'cancel')"
  />
  <KestrelWorkingCopyLoadDialog :open="loadAsked" @confirm="emit('drop', true)" @cancel="emit('drop', false)" />
  <KestrelEditorConflictDialog
    v-if="loadConflict"
    :conflict="loadConflict"
    :fields="fields"
    :values="loadValues"
    :blocks-field="blocksField"
    :busy="false"
    :can-recreate="false"
    :has-revisions="hasRevisions"
    working-copy="load"
    :base-unknown="loadBaseUnknown"
    :workflow="workflow"
    @resolve="(mine: string[], blocks: string[]) => emit('resolve', mine, blocks)"
    @save-mine="emit('takeCopy')"
    @take-stored="emit('closeLoad')"
    @close="emit('closeLoad')"
  />
</template>
