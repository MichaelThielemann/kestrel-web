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
  menu?: boolean
  removeOnly?: boolean
  removeBeside?: boolean
  total?: number
}>()

const emit = defineEmits<{
  duplicate: []
  remove: []
  move: [dir: -1 | 1]
}>()

const { t } = useT()
const named = computed(() => ({ n: props.n, row: props.name }))
const moves = computed(() =>
  (props.total ?? 0) > 1
    ? [
        {
          value: 'up',
          label: t('blocks.menuMoveUp'),
          icon: 'arrow-up' as const,
          disabled: props.disabled || props.n === 1,
        },
        {
          value: 'down',
          label: t('blocks.menuMoveDown'),
          icon: 'arrow-down' as const,
          disabled: props.disabled || props.n === props.total,
        },
      ]
    : [],
)
const items = computed<MenuItem[]>(() => [
  ...moves.value,
  ...(props.duplicateBlocked
    ? []
    : [{ value: 'duplicate', label: t('field.repeater.duplicate'), icon: 'copy' as const, disabled: props.disabled }]),
  ...(props.removeBeside
    ? []
    : [{ value: 'remove', label: t('common.delete'), icon: 'trash' as const, danger: true, disabled: props.disabled }]),
])

let chosen = ''

function act(event: Event) {
  if (chosen === '') return
  event.preventDefault()
  if (chosen === 'duplicate') emit('duplicate')
  else if (chosen === 'up' || chosen === 'down') emit('move', chosen === 'up' ? -1 : 1)
  else emit('remove')
  chosen = ''
}
</script>

<template>
  <KestrelUiTooltip v-if="removeOnly">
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
  <KestrelUiActionMenu
    v-else-if="menu && items.length"
    :items="items"
    :label="t('field.repeater.row_more', named)"
    @select="
      (value: string) => {
        chosen = value
      }
    "
    @close-auto-focus="act"
  />
  <span v-else-if="!menu" class="ui-repeater__actions">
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
