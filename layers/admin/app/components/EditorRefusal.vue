<script setup lang="ts">
import { computed, inject, useTemplateRef, type ComponentPublicInstance } from 'vue'
import type { LimitPlace } from '../composables/useLimitPlaces'
import { useT } from '#kestrel-admin/composables/useT'
import { placesOf, pointersOf, type DisplayText } from '../utils/display-text'
import { goToReachable } from '../utils/go-to-place'
import { unshownFields } from '../utils/notice-place'
import { useHeldHeight } from '../composables/useHeldHeight'
import { editorFormContextKey } from '../utils/editor-form-context'

const props = defineProps<{
  places: readonly LimitPlace[]
  blocked: boolean
  error?: DisplayText
  tone?: 'error' | 'warning'
  jumps: boolean
  unread?: DisplayText
  corrected?: DisplayText
  marked?: readonly string[]
}>()
const emit = defineEmits<{ jump: [place: LimitPlace]; lead: [pointer: string]; reveal: []; dismissCorrected: [] }>()

const { t } = useT()

const said = computed(() => placesOf(props.error ?? '').places ?? [])
const named = computed(() =>
  said.value.length
    ? [...said.value.flatMap(({ place, pointer }) => place ?? pointer ?? []), ...(props.marked ?? [])]
    : [],
)
const pointers = computed(() => pointersOf(props.error ?? ''))
const offersJump = computed(() => props.jumps && pointers.value.length === 0)

const box = useTemplateRef<HTMLElement>('box')
const height = useHeldHeight(box, () => props.error)

const reloadPage = () => reloadNuxtApp({ force: true })

const form = inject(editorFormContextKey, null)
const unshown = computed(() =>
  form ? unshownFields(form.fields.value, form.renderable.value, form.blocksField.value) : [],
)
const shownPlaces = computed(() => props.places.filter(({ field }) => !unshown.value.includes(field)))
const alert = useTemplateRef<ComponentPublicInstance>('alert')
function lead(pointer: string) {
  const root = alert.value?.$el instanceof Element ? alert.value.$el.closest('form') : null
  if (root && form)
    void goToReachable(
      root,
      pointers.value,
      { blocksField: form.blocksField.value, values: form.values, showBlock: (id) => form.revealBlock?.(id) },
      { from: pointer },
    )
}
</script>

<template>
  <div v-if="error || height" ref="box" class="editor__refusal" :style="{ minBlockSize: height }">
    <KestrelUiAlert v-if="error" ref="alert" :variant="tone ?? 'error'" class="editor__error">
      <KestrelUiMessageLines
        class="editor__error-text"
        :text="error"
        link-places
        :locale-href="form?.localeHref"
        @place="lead"
      />
      <template v-if="offersJump" #actions
        ><KestrelUiButton
          type="button"
          variant="secondary"
          size="sm"
          class="editor__error-action"
          @click="emit('reveal')"
          >{{ t('editor.blocksJumpToFirst') }}</KestrelUiButton
        ></template
      >
    </KestrelUiAlert>
  </div>
  <KestrelUiAlert
    v-if="corrected"
    variant="info"
    dismissible
    class="editor__error"
    data-test="editor-corrected"
    @dismiss="emit('dismissCorrected')"
  >
    <KestrelUiMessageLines class="editor__error-text" :text="corrected" link-places @place="emit('lead', $event)" />
  </KestrelUiAlert>
  <KestrelUiAlert v-if="unread" variant="warning" class="editor__error">
    <KestrelUiMessageLines class="editor__error-text" :text="unread" />
    <template #actions
      ><KestrelUiButton
        type="button"
        variant="secondary"
        size="sm"
        class="editor__error-action"
        data-test="editor-reload-page"
        @click="reloadPage"
        >{{ t('editor.reloadPage') }}</KestrelUiButton
      ></template
    >
  </KestrelUiAlert>
  <KestrelEditorStrayNotice v-if="form?.canWrite.value" kind="types" @jump="emit('lead', $event)" />
  <KestrelEditorLimitNotice
    :places="shownPlaces"
    :blocked="blocked"
    :named-in-refusal="named"
    @jump="emit('jump', $event)"
  />
  <KestrelEditorMissingNotice
    v-if="form?.canWrite.value"
    :named-in-refusal="named"
    :unshown="unshown"
    :limits="places"
    @jump="emit('lead', $event.pointer)"
  />
  <KestrelEditorStrayNotice v-if="form?.canWrite.value" kind="values" @jump="emit('lead', $event)" />
  <KestrelEditorCleanedNotice v-if="form?.canWrite.value" @jump="emit('lead', $event)" />
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .editor {
    &__error-text {
      overflow-wrap: anywhere;
    }
    &__error-action {
      max-width: 100%;
      white-space: normal;
      text-align: start;
    }
  }
}
</style>
