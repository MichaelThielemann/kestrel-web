<script setup lang="ts">
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  singletons: readonly AdminCollection[]
  create: boolean
}>()

const { t } = useT()

const states = computed(() => {
  if (props.singletons.length === 0) return []
  const workflows = props.singletons.flatMap((entry) => entry.workflow ? [entry.workflow] : [])
  if (workflows.length === 0) return [{ workflow: undefined, status: undefined }]
  return workflows.flatMap((workflow) => [workflow.draft, workflow.live].map((status) => ({ workflow, status })))
})
</script>

<template>
  <div class="system-bar-reserve">
    <div v-for="(state, index) in states" :key="index" class="singleton-actions">
      <KestrelEditorStatus class="singleton-actions__ampel" steady beside-save dirty :workflow="state.workflow" :status="state.status" />
      <KestrelUiSaveButton state="save" off :label="t('editor.conflictRecreate')" />
    </div>
    <KestrelUiButton v-if="create" to="#" disabled tabindex="-1" variant="primary" size="sm" icon="plus">{{ t('users.new') }}</KestrelUiButton>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .system-bar-reserve {
    display: inline-grid;
    justify-items: end;

    > * {
      grid-area: 1 / 1;
    }
  }
}
</style>
