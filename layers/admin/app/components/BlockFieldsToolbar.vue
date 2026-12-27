<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  name: string
  canUp: boolean
  canDown: boolean
  hidden?: boolean
  canHide?: boolean
  hintOnHide?: boolean
  visibilityNoteId?: string
  visibilityNote?: string
  disabled?: boolean
}>()
const emit = defineEmits<{ move: [dir: -1 | 1]; duplicate: []; remove: []; 'update-hidden': [hidden: boolean] }>()

const { t } = useT()
</script>

<template>
  <div class="block-fields-toolbar" role="toolbar" :aria-label="t('blocks.inspectorActions', { name })">
    <KestrelUiTooltip side="bottom">
      <KestrelUiButton
        type="button"
        variant="icon"
        size="sm"
        icon="arrow-up"
        :disabled="disabled"
        :aria-disabled="!canUp ? 'true' : undefined"
        :aria-label="t('blocks.inspectorUp')"
        @click="emit('move', -1)"
      />
      <template #content>{{ t('blocks.inspectorUp') }}</template>
    </KestrelUiTooltip>
    <KestrelUiTooltip side="bottom">
      <KestrelUiButton
        type="button"
        variant="icon"
        size="sm"
        icon="arrow-down"
        :disabled="disabled"
        :aria-disabled="!canDown ? 'true' : undefined"
        :aria-label="t('blocks.inspectorDown')"
        @click="emit('move', 1)"
      />
      <template #content>{{ t('blocks.inspectorDown') }}</template>
    </KestrelUiTooltip>
    <KestrelUiSeparator size="sm" />
    <template v-if="canHide">
      <KestrelUiTooltip side="bottom">
        <KestrelUiButton
          type="button"
          variant="icon"
          size="sm"
          icon="eye-off"
          :disabled="disabled"
          :aria-label="t('blocks.inspectorHide')"
          :aria-pressed="hidden"
          :aria-describedby="visibilityNoteId"
          @click="emit('update-hidden', !hidden)"
        />
        <template #content>{{ t('blocks.inspectorHide') }}</template>
      </KestrelUiTooltip>
      <KestrelUiFieldHelp v-if="hintOnHide && visibilityNote" side="bottom" :name="t('blocks.inspectorHide')">{{
        visibilityNote
      }}</KestrelUiFieldHelp>
    </template>
    <KestrelUiTooltip side="bottom">
      <KestrelUiButton
        type="button"
        variant="icon"
        size="sm"
        icon="copy"
        :disabled="disabled"
        :aria-label="t('blocks.inspectorDuplicate')"
        @click="emit('duplicate')"
      />
      <template #content>{{ t('blocks.inspectorDuplicate') }}</template>
    </KestrelUiTooltip>
    <KestrelUiButton
      type="button"
      class="block-fields-toolbar__remove"
      variant="danger"
      size="sm"
      icon="trash"
      :disabled="disabled"
      @click="emit('remove')"
      >{{ t('blocks.menuRemove') }}</KestrelUiButton
    >
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .block-fields-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    --ui-bar-gap: var(--k-space-2);
    gap: var(--ui-bar-gap);
    padding: 0 var(--k-space-6) var(--k-space-6) var(--editor-pane-inset, var(--k-space-10));

    .ui-field-help {
      inline-size: var(--k-h-control-sm);
      min-inline-size: var(--k-h-control-sm);
      block-size: var(--k-h-control-sm);
      min-block-size: var(--k-h-control-sm);
      margin-block: 0;
      border-radius: var(--k-radius-md);
    }

    &__remove {
      margin-inline-start: auto;
    }
  }
}
</style>
