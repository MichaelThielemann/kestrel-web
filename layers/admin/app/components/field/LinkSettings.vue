<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '../ui/Button.vue'
import UiField from '../ui/Field.vue'
import UiTextInput from '../ui/TextInput.vue'
import UiPopover from '../ui/Popover.vue'
import UiStatusDot from '../ui/StatusDot.vue'
import { useCorrectedInput } from '#kestrel-admin/composables/useCorrectedInput'
import { linkCorrection } from '../../utils/link-correction'
import type { LinkType } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  currentType: LinkType
  disabled?: boolean
  active?: boolean
  lang?: string
}>()

const hash = defineModel<string>('hash', { required: true })
const label = defineModel<string>('label', { required: true })

const { t } = useT()
const { note, leave } = useCorrectedInput(hash, linkCorrection('hash'))
const open = ref(false)
const root = ref<HTMLElement | null>(null)
const field = computed(() =>
  open.value ? (root.value?.closest<HTMLElement>('.ui-combobox__anchor, .ui-link__text-wrap') ?? undefined) : undefined,
)
</script>

<template>
  <span ref="root" class="ui-link-settings">
    <UiPopover v-model:open="open" side="bottom" align="end" :anchor="field">
      <template #trigger>
        <UiButton
          type="button"
          variant="ghost"
          size="sm"
          icon="settings"
          class="ui-link-settings__trigger"
          :disabled="disabled"
          :aria-label="t('field.link.settings')"
        />
      </template>

      <div class="u-stack">
        <UiField v-if="currentType === 'internal'" :label="t('field.link.anchor')" :note="note">
          <template #default="f">
            <UiTextInput
              v-model="hash"
              :disabled="disabled"
              :placeholder="t('field.link.hash_placeholder')"
              spellcheck="false"
              autocapitalize="off"
              autocorrect="off"
              v-bind="f"
              @change="leave()"
            />
          </template>
        </UiField>
        <UiField
          :label="t('field.link.text')"
          :cleanable="{
            value: label,
            disabled,
            write: (value: string) => {
              label = value
            },
          }"
        >
          <template #default="f">
            <UiTextInput
              v-model="label"
              :lang="lang"
              :disabled="disabled"
              :placeholder="t('field.link.label_placeholder')"
              v-bind="f"
            />
          </template>
        </UiField>
      </div>
    </UiPopover>
    <UiStatusDot v-if="active" tone="accent" class="ui-link-settings__mark" />
  </span>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-link-settings {
    position: relative;
    display: inline-flex;
    flex: none;
  }
  .ui-link-settings__trigger {
    &.ui-button {
      @include mixins.control-icon;
    }
  }
  .ui-combobox__anchor .ui-link-settings__trigger {
    min-block-size: var(--k-h-target-min);
    min-inline-size: var(--k-h-target-min);
  }
  .ui-link-settings__mark {
    position: absolute;
    inset-block-start: var(--k-space-2);
    inset-inline-end: var(--k-space-2);
    pointer-events: none;
  }
}
</style>
