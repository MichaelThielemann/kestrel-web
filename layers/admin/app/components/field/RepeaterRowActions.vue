<script setup lang="ts">
import { computed } from 'vue'
import UiButton from '../ui/Button.vue'
import UiIcon from '../ui/Icon.vue'
import type { MenuItem } from '../ui/Menu.vue'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  name: string
  n: number
  disabled?: boolean
  duplicateBlocked?: boolean
  narrow?: boolean
}>()

const emit = defineEmits<{
  duplicate: []
  remove: []
}>()

const { t } = useT()
const named = computed(() => ({ n: props.n, row: props.name }))
const items = computed<MenuItem[]>(() => [
  ...(props.duplicateBlocked ? [] : [{ value: 'duplicate', label: t('field.repeater.duplicate'), disabled: props.disabled }]),
  { value: 'remove', label: t('common.delete'), danger: true, disabled: props.disabled },
])

let chosen = ''

function act(event: Event) {
  if (chosen === '') return
  event.preventDefault()
  if (chosen === 'duplicate') emit('duplicate')
  else emit('remove')
  chosen = ''
}
</script>

<template>
  <KestrelUiActionMenu v-if="narrow" :items="items" :label="t('field.repeater.row_more', named)" trigger-class="ui-sort-row__btn ui-repeater__more" @select="(value: string) => { chosen = value }" @close-auto-focus="act">
    <UiIcon name="more-horizontal" :size="16" />
  </KestrelUiActionMenu>
  <span v-else class="ui-repeater__actions">
    <KestrelUiTooltip v-if="!duplicateBlocked">
      <UiButton
        variant="bare"
        class="ui-sort-row__btn ui-repeater__duplicate"
        :aria-label="t('field.repeater.duplicate_label', named)"
        :disabled="disabled"
        @click="emit('duplicate')"
      >
        <UiIcon name="copy" :size="16" />
      </UiButton>
      <template #content>{{ t('field.repeater.duplicate_label', named) }}</template>
    </KestrelUiTooltip>
    <span v-else class="ui-repeater__duplicate-gap" aria-hidden="true" />
    <KestrelUiTooltip>
      <UiButton
        variant="bare"
        class="ui-sort-row__btn ui-sort-row__btn--remove ui-repeater__remove"
        :aria-label="t('field.repeater.remove_label', named)"
        :disabled="disabled"
        @click="emit('remove')"
      >
        <UiIcon name="trash" :size="16" />
      </UiButton>
      <template #content>{{ t('field.repeater.remove_label', named) }}</template>
    </KestrelUiTooltip>
  </span>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-repeater {
    &__actions {
      display: flex;
      flex: none;
      gap: var(--k-space-2);
    }

    &__duplicate-gap {
      width: var(--k-h-control-sm);
      height: var(--k-h-control-sm);
    }
  }
}
</style>
