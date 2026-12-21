<script setup lang="ts">
import { getLocalTimeZone, parseDateTime } from '@internationalized/date'
import type { WorkflowDialogRequest } from '../utils/workflow-transitions'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  request: WorkflowDialogRequest | null
  busy: boolean
  dirty: boolean
}>()
const emit = defineEmits<{
  run: [comment: string]
  schedule: [at: number]
  cancel: []
}>()

const { t, lang } = useT()
const comment = ref('')
const when = ref<string | null>(null)
const incomplete = ref(false)
const attempted = ref(false)
const replacing = ref(false)
const zone = getLocalTimeZone()

const open = computed(() => props.request !== null)
const body = ref<HTMLElement | null>(null)
function focusFirstField(event: Event): void {
  const field = body.value?.querySelector<HTMLElement>('textarea, input, [role="spinbutton"]')
  if (field === null || field === undefined) return
  event.preventDefault()
  field.focus()
}
const scheduling = computed(() => props.request?.kind === 'schedule')
const at = computed(() => {
  if (when.value === null) return null
  try {
    return parseDateTime(when.value).toDate(zone).getTime()
  } catch {
    return null
  }
})
const past = computed(() => at.value !== null && at.value <= Date.now())
const whenProblem = computed(() => {
  if (!attempted.value) return null
  if (incomplete.value) return null
  if (at.value === null) return t('workflow.scheduleEmpty')
  return past.value ? t('workflow.schedulePast') : null
})
const commentProblem = computed(() => (attempted.value && props.request?.comment === 'required' && comment.value.trim() === '' ? t('workflow.commentMissing') : null))

function words(ms: number): string {
  try {
    return new Intl.DateTimeFormat(lang.value, { dateStyle: 'full', timeStyle: 'short', timeZone: zone }).format(new Date(ms))
  } catch {
    return new Date(ms).toLocaleString()
  }
}
const result = computed(() => (at.value === null || past.value ? '' : t('workflow.scheduleResult', { when: words(at.value) })))
const existingWords = computed(() => (props.request?.existingAt === undefined ? '' : words(props.request.existingAt)))

const title = computed(() => {
  if (replacing.value) return t('workflow.scheduleReplaceTitle')
  const action = props.request?.action ?? ''
  return scheduling.value ? t('workflow.scheduleTitle', { action }) : t('workflow.runTitle', { action })
})

watch(() => props.request, () => {
  comment.value = ''
  when.value = null
  incomplete.value = false
  attempted.value = false
  replacing.value = false
})

function confirm(): void {
  attempted.value = true
  if (scheduling.value) {
    if (at.value === null || past.value || incomplete.value) return
    if (props.request?.existingAt !== undefined && !replacing.value) {
      replacing.value = true
      return
    }
    emit('schedule', at.value)
    return
  }
  if (props.request?.comment === 'required' && comment.value.trim() === '') return
  emit('run', comment.value.trim())
}

function back(): void {
  if (replacing.value) replacing.value = false
  else emit('cancel')
}
</script>

<template>
  <KestrelUiDialog :open="open" :title="title" @update:open="(value) => { if (!value && !busy) emit('cancel') }" @open-auto-focus="focusFirstField">
    <div v-if="request" ref="body" class="ui-dialog__stack">
      <template v-if="replacing">
        <KestrelUiAlert variant="warning">{{ t('workflow.scheduleReplaceBody', { action: request.action, when: existingWords }) }}</KestrelUiAlert>
        <p v-if="result">{{ result }}</p>
      </template>
      <template v-else-if="scheduling">
        <KestrelUiAlert v-if="dirty" variant="info">{{ t('workflow.scheduleDirty') }}</KestrelUiAlert>
        <KestrelUiField v-slot="fieldProps" :label="t('workflow.scheduleWhen')" :hint="t('workflow.scheduleZone', { zone })" hint-visible :error="whenProblem" required>
          <KestrelUiDatePicker
            v-model="when"
            precision="datetime"
            :time-zone="zone"
            :aria-label="t('workflow.scheduleWhen')"
            :describedby="fieldProps['aria-describedby']"
            :invalid="whenProblem !== null || (attempted && incomplete)"
            :reveal="attempted"
            @incomplete="incomplete = $event"
          />
        </KestrelUiField>
        <p v-if="result" class="workflow-dialog__result" aria-live="polite">{{ result }}</p>
        <KestrelUiAlert v-if="request.existingAt !== undefined" variant="warning">{{ t('workflow.scheduleReplaceBody', { action: request.action, when: existingWords }) }}</KestrelUiAlert>
      </template>
      <template v-else>
        <KestrelUiAlert v-if="dirty" variant="info">{{ t('workflow.saveFirst') }}</KestrelUiAlert>
        <KestrelUiField v-if="request.comment !== 'none'" v-slot="fieldProps" :label="t('workflow.commentLabel')" :hint="t(request.comment === 'required' ? 'workflow.commentRequired' : 'workflow.commentOptional')" hint-visible :error="commentProblem" :required="request.comment === 'required'">
          <KestrelUiTextarea v-bind="fieldProps" v-model="comment" :rows="4" />
        </KestrelUiField>
      </template>
    </div>
    <template #footer>
      <KestrelUiButton variant="ghost" :disabled="busy" @click="back">{{ replacing ? t('workflow.scheduleBack') : t('common.cancel') }}</KestrelUiButton>
      <KestrelUiButton variant="primary" :loading="busy" @click="confirm">{{ replacing ? t('workflow.scheduleReplaceConfirm') : scheduling ? t('workflow.scheduleConfirm') : (request?.action ?? '') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .workflow-dialog__result {
    margin: 0;
    color: var(--k-text-primary);
  }
}
</style>
