<script setup lang="ts">
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  singletons: readonly AdminCollection[]
  presence: boolean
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
      <KestrelPresenceStatus v-if="presence" :names="[]" enabled />
      <KestrelEditorStatus class="singleton-actions__ampel" steady compact no-working-copy reserve-date dirty :workflow="state.workflow" :status="state.status" />
      <span class="system-bar-reserve__stack">
        <KestrelUiButton v-for="label in [t('common.save'), t('editor.conflictRecreate')]" :key="label" to="#" disabled tabindex="-1" variant="primary" size="sm" icon="save">{{ label }}</KestrelUiButton>
      </span>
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

    > *,
    &__stack > * {
      grid-area: 1 / 1;
    }

    &__stack {
      display: inline-grid;
    }
  }
}
</style>
