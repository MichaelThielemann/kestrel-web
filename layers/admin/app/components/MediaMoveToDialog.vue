<script setup lang="ts">
import { computed, ref } from 'vue'
import type { StartFailure } from '#kestrel-admin/composables/useBulkStart'
import type { MoveQuestion } from '#kestrel-admin/composables/useMediaMoveTo'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ question: MoveQuestion | null; busy: boolean; startFailure?: StartFailure | null }>()
const target = defineModel<string | null>('target', { required: true })
const emit = defineEmits<{ confirm: []; close: []; openerGone: [event: Event] }>()

const { t } = useT()
const term = ref('')
const options = computed(() => {
  const words = term.value.trim().toLowerCase()
  return (props.question?.options ?? []).filter(({ label }) => label.toLowerCase().includes(words))
})
const chosen = computed<string | string[] | null>({
  get: () => target.value,
  set: (value) => {
    target.value = typeof value === 'string' ? value : null
  },
})
const selected = computed(() => (props.question?.options ?? []).filter(({ value }) => value === target.value))
</script>

<template>
  <KestrelUiDialog
    :open="question !== null"
    nested
    :title="question?.title ?? ''"
    :title-file="question?.name"
    :locked="busy"
    @update:open="
      (is) => {
        if (!is) emit('close')
      }
    "
    @opener-gone="emit('openerGone', $event)"
  >
    <div v-if="question" class="ui-dialog__stack">
      <KestrelUiFactsBox :lines="question.facts" />
      <KestrelUiAlert v-if="question.nowhere" variant="info" live="off"
        ><KestrelUiMessageLines :text="question.nowhere"
      /></KestrelUiAlert>
      <KestrelUiField v-else :label="t('media.moveTo.folder')" required>
        <template #default="{ id, 'aria-describedby': describedby, required }">
          <KestrelUiCombobox
            v-model="chosen"
            :input-id="id"
            :describedby="describedby"
            :required="required"
            :options="options"
            :selected="selected"
            :disabled="busy"
            :clearable="false"
            break-names
            :placeholder="t('media.moveTo.placeholder')"
            content-class="ui-combobox__content--anchored"
            @search="term = $event"
          />
        </template>
      </KestrelUiField>
      <KestrelBulkStartFailure v-if="startFailure" :failure="startFailure" />
    </div>
    <template #footer>
      <KestrelUiDialogCancel :disabled="busy" @cancel="emit('close')" />
      <KestrelUiDisabledHint :reason="question?.reason">
        <KestrelUiButton
          variant="primary"
          :loading="busy"
          :disabled="busy || question?.reason !== undefined"
          data-test="move-confirm"
          @click="emit('confirm')"
          >{{ question?.button }}</KestrelUiButton
        >
      </KestrelUiDisabledHint>
    </template>
  </KestrelUiDialog>
</template>
