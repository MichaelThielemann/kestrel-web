<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId } from 'vue'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import type { IconName } from '../../utils/icons'
import type { SaveButtonState } from '../../utils/save-button-state'
import { savedWhenText } from '../../utils/saved-when'

const props = withDefaults(
  defineProps<{
    state: SaveButtonState
    off?: boolean
    label?: string
    name?: string
    tip?: string
    reason?: string
    savedAt?: number | null
    form?: string
    variant?: 'primary' | 'secondary'
    type?: 'submit' | 'button'
    size?: 'sm' | 'md'
    iconOnly?: boolean
  }>(),
  {
    off: false,
    label: undefined,
    name: undefined,
    tip: undefined,
    reason: undefined,
    savedAt: null,
    form: undefined,
    variant: 'primary',
    size: 'md',
    iconOnly: false,
    type: 'submit',
  },
)
const emit = defineEmits<{ press: [] }>()

const CLOCK_TICK_MS = 30_000

const { t } = useT()
const { lang, formatDate } = useAdminFormat()
const describedId = useId()

const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  clock = setInterval(() => {
    now.value = Date.now()
  }, CLOCK_TICK_MS)
})
onUnmounted(() => {
  if (clock !== null) clearInterval(clock)
  clock = null
})

const saved = computed(() => props.state === 'saved')
const inactive = computed(() => props.off || props.state !== 'save')
const word = computed(() => {
  if (props.state === 'saving') return t('editorStatus.word.saving')
  return saved.value ? t('editorStatus.word.saved') : (props.label ?? t('common.save'))
})
const words = computed(() => [
  ...new Set([
    t('common.save'),
    t('editorStatus.word.saving'),
    t('editorStatus.word.saved'),
    ...(props.label ? [props.label] : []),
  ]),
])
const icon = computed<IconName>(() => (saved.value ? 'check' : 'save'))
const when = computed(() =>
  saved.value && props.savedAt
    ? savedWhenText(t, lang.value, formatDate, props.savedAt, Math.max(now.value, props.savedAt))
    : undefined,
)
const description = computed(() => (saved.value ? when.value : props.off ? props.reason : undefined))
const accessibleName = computed(() =>
  props.state === 'save' && props.name ? props.name : props.iconOnly ? word.value : undefined,
)
const tooltip = computed(() => {
  if (saved.value) return when.value ?? (props.iconOnly ? word.value : undefined)
  if (props.off) return props.reason
  return props.tip ?? (props.iconOnly ? word.value : undefined)
})
</script>

<template>
  <span class="ui-save-button">
    <KestrelUiTooltip side="bottom" :disabled="!tooltip" :touch="inactive">
      <KestrelUiButton
        :type="type"
        :form="form"
        :variant="variant"
        :size="size"
        class="ui-save-button__button"
        :data-state="state"
        :icon="iconOnly ? icon : undefined"
        :loading="state === 'saving'"
        :aria-disabled="inactive && state !== 'saving' ? true : undefined"
        :aria-describedby="description ? describedId : undefined"
        :aria-label="accessibleName"
        @click="inactive || emit('press')"
      >
        <template v-if="!iconOnly" #default>
          <span class="ui-save-button__words">
            <span class="ui-save-button__word">
              <KestrelUiSpinner v-if="state === 'saving'" class="ui-save-button__mark" />
              <KestrelUiIcon v-else :name="icon" class="ui-save-button__mark" />
              <span>{{ word }}</span>
            </span>
            <span
              v-for="ghost in words"
              :key="ghost"
              class="ui-save-button__ghost"
              :data-word="ghost"
              aria-hidden="true"
            />
          </span>
        </template>
      </KestrelUiButton>
      <template #content>{{ tooltip }}</template>
    </KestrelUiTooltip>
    <span v-if="description" :id="describedId" class="ui-save-button__description">{{ description }}</span>
  </span>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-save-button {
    display: inline-flex;

    &__description {
      @include mixins.sr-only;
    }

    &__words {
      display: grid;
      justify-items: center;

      > * {
        grid-area: 1 / 1;
      }
    }

    &__word,
    &__ghost {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-8);
      white-space: nowrap;
    }

    &__ghost {
      block-size: 0;
      overflow: hidden;
      padding-inline-start: calc(var(--_mark) + var(--k-space-8));

      &::before {
        content: attr(data-word);
      }
    }

    &__mark {
      inline-size: var(--_mark);
      block-size: var(--_mark);
    }

    &__button {
      --_mark: var(--k-icon-md);
      flex: 1 0 auto;

      &.ui-button--sm {
        --_mark: var(--k-icon-sm);
      }

      &:has(.ui-save-button__words) > .ui-button__spinner {
        display: none;
      }

      &.ui-button--disabled[data-state='saved'] {
        color: var(--k-text-secondary);
        cursor: default;
      }
    }
  }
}
</style>
