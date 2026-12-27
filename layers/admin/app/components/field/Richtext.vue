<script setup lang="ts">
import { computed, onUnmounted, useTemplateRef } from 'vue'
import UiTextarea from '../ui/Textarea.vue'
import UiField from '../ui/Field.vue'
import UiRichtext from '../ui/Richtext.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import type { DisplayText } from '../../utils/display-text'
import { contentLang } from '../../utils/field-lang'
import { resolveRichtextConfig } from '../../utils/richtext-options'
import { BLOCK_SCOPE_PREFIX, editorFormContextKey, fieldScopeKey } from '../../utils/editor-form-context'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { useAwaitedChange } from '../../composables/useAwaitedChange'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const { t } = useT()
const form = inject(editorFormContextKey, null)
const scope = inject(fieldScopeKey, null)
const model = defineModel<string | null>()
const viewOnly = useViewOnly()
const words = ref<number | null>(null)
const note = ref<DisplayText | null>(null)
const counter = computed(() =>
  words.value === null
    ? undefined
    : t(words.value === 1 ? 'richtext.words_one' : 'richtext.words_other', { n: words.value }),
)
const required = computed(() => !!props.field.required)
const lang = computed(() => contentLang(props.field, props.locale))
const inBlock = scope?.startsWith(BLOCK_SCOPE_PREFIX) === true
const removed = (value: string) =>
  form?.removedFrom?.(inBlock ? scope.slice(BLOCK_SCOPE_PREFIX.length) : null, props.fieldKey ?? '', value)
const after = useAwaitedChange(() => (scope === null ? [] : [inBlock ? (form?.blocksField.value ?? '') : scope]))
const held = computed(() => (scope === null ? undefined : after.value === undefined ? {} : { after: after.value }))
const announced = computed(() => {
  const state = form?.saveState?.value.state
  if (state === 'saving') return t('editorStatus.detail.saving')
  return state === 'saved' ? t('editorStatus.detail.saved') : ''
})
const richtext = useTemplateRef<{ leaveFullscreen: () => Promise<void>; rewrite: (html: string) => boolean }>(
  'richtext',
)
const stopGivingWay = form?.onRefusedSave?.(async () => {
  await richtext.value?.leaveFullscreen()
})
onUnmounted(() => stopGivingWay?.())
function takeCleaned(value: string): void {
  if (!richtext.value?.rewrite(value)) model.value = value
}
const config = computed(() => resolveRichtextConfig(fieldIs(props.field, 'richtext') ? props.field.options : undefined))
</script>

<template>
  <UiField
    :id="id"
    :label="name"
    :hint="hint"
    :error="error"
    :warning="gap"
    :required="required"
    :counter="counter"
    :note="viewOnly ? undefined : note"
    :cleanable="{ value: model, multiline: true, counted: false, disabled, write: takeCleaned }"
  >
    <template #default="f">
      <UiTextarea v-if="viewOnly && (!model || model === '<p></p>')" model-value="" readonly v-bind="f" />
      <UiRichtext
        v-else
        ref="richtext"
        v-model="model"
        v-model:note="note"
        :id="f.id"
        :disabled="disabled"
        :readonly="viewOnly"
        :locale="locale"
        :lang="lang"
        :config="config"
        :rebase-key="form?.baselineGeneration.value"
        :removed="removed"
        :held="held"
        :blocks="form?.blocksField.value !== ''"
        :aria-label="name"
        :describedby="f['aria-describedby']"
        :invalid="f['aria-invalid'] === 'true'"
        :warning="!!f.class"
        :required="!!f.required"
        @words="words = $event"
      >
        <template v-if="form?.saveState" #fullscreenStatus>
          <KestrelUiLiveStatus :message="announced" />
          <KestrelUiBadge v-if="form.saveState.value.behind" variant="warning">{{
            t('editorStatus.word.behind')
          }}</KestrelUiBadge>
          <KestrelUiSaveButton
            :state="form.saveState.value.state"
            :off="form.saveState.value.off"
            :label="form.saveState.value.label"
            :name="form.saveState.value.name"
            :reason="t('editor.noChangesToSave')"
            :saved-at="form.saveState.value.savedAt"
            :form="form.saveState.value.formId"
            size="sm"
          />
        </template>
      </UiRichtext>
    </template>
  </UiField>
</template>
