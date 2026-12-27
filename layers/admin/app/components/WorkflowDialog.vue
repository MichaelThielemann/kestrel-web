<script setup lang="ts">
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { leavesContent } from '../utils/route-update'
import { getLocalTimeZone, parseDateTime } from '@internationalized/date'
import { commentProblemOf, type ScheduleReason, type WorkflowDialogRequest } from '../utils/workflow-transitions'
import { useT } from '#kestrel-admin/composables/useT'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'

const props = defineProps<{
  request: WorkflowDialogRequest | null
  busy: boolean
  dirty: boolean
  blocked?: ScheduleReason | null
  name?: string
}>()
const emit = defineEmits<{
  run: [comment: string]
  withoutInput: [comment: string]
  schedule: [at: number]
  cancel: []
}>()

const { t } = useT()
const { formatMoment } = useAdminFormat()
const comment = ref('')
const when = ref<string | null>(null)
const incomplete = ref(false)
const attempted = ref(false)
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
const commentProblem = computed(() =>
  attempted.value && props.request?.comment === 'required' ? commentProblemOf(t, comment.value) : null,
)

const result = computed(() =>
  at.value === null || past.value || incomplete.value
    ? ''
    : t('workflow.scheduleResult', { when: formatMoment(at.value) }),
)
const existingWords = computed(() =>
  props.request?.existingAt === undefined ? '' : formatMoment(props.request.existingAt),
)

const title = computed(() => {
  const action = props.request?.action ?? ''
  if (scheduling.value) return t('workflow.scheduleTitle', { action })
  if (!props.name) return t('workflow.runTitle', { action })
  const verb = props.request?.verb
  return t(verb === undefined ? 'workflow.runTitleOf' : `workflow.runTitleOf.${verb}`, { action, name: props.name })
})

watch(
  () => props.request,
  (next, previous) => {
    if (next?.refused !== undefined && previous?.action === next.action) return
    comment.value = ''
    when.value = null
    incomplete.value = false
    attempted.value = false
  },
)

function commentMissing(): boolean {
  if (props.request?.comment !== 'required' || commentProblemOf(t, comment.value) === null) return false
  body.value?.querySelector('textarea')?.focus()
  return true
}

function confirmWithoutInput(): void {
  attempted.value = true
  if (commentMissing()) return
  emit('withoutInput', comment.value)
}

function confirm(): void {
  attempted.value = true
  if (scheduling.value) {
    if (at.value === null || past.value || incomplete.value) return
    emit('schedule', at.value)
    return
  }
  if (commentMissing()) return
  emit('run', comment.value)
}

const mayClose = useUnsavedInput(
  () => open.value && (comment.value !== '' || when.value !== null || incomplete.value),
  { guard: true, updateDrops: leavesContent },
)
async function close(): Promise<void> {
  if (!props.busy && (await mayClose())) emit('cancel')
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    :title="title"
    ignore-double-click
    @update:open="
      (value) => {
        if (!value) close()
      }
    "
    @open-auto-focus="focusFirstField"
  >
    <div v-if="request" ref="body" class="ui-dialog__stack">
      <template v-if="scheduling">
        <KestrelUiAlert v-if="blocked" variant="warning">
          <p>{{ blocked.lead }}</p>
          <KestrelUiFailureLines :cause="blocked.cause" :fix="blocked.fix" />
        </KestrelUiAlert>
        <KestrelUiAlert v-if="dirty" variant="info">{{ t('workflow.scheduleDirty') }}</KestrelUiAlert>
        <KestrelUiAlert v-if="request.existingAt !== undefined" variant="warning">{{
          t('workflow.scheduleReplaceBody', { action: request.action, when: existingWords })
        }}</KestrelUiAlert>
        <KestrelUiField
          v-slot="fieldProps"
          :label="t('workflow.scheduleWhen')"
          :hint="t('workflow.scheduleZone', { zone })"
          hint-visible
          :error="whenProblem"
          required
        >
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
      </template>
      <template v-else>
        <KestrelUiAlert v-if="request.takesOffline" variant="warning">{{ t('workflow.goesOffline') }}</KestrelUiAlert>
        <template v-if="request.refused">
          <KestrelUiAlert :variant="request.refused.tone" class="workflow-dialog__refusal"
            ><KestrelUiMessageLines :text="request.refused.text" link-places
          /></KestrelUiAlert>
          <p class="workflow-dialog__result">{{ t('workflow.inputLost') }}</p>
          <KestrelUiAlert v-if="request.keepsCopy" variant="info">{{ t('workflow.copyStays') }}</KestrelUiAlert>
        </template>
        <KestrelUiAlert v-else-if="dirty && request.savesToCopy" variant="info">{{
          t('workflow.saveToCopyFirst')
        }}</KestrelUiAlert>
        <KestrelUiAlert v-else-if="request.keepsCopy" variant="info">{{ t('workflow.copyKept') }}</KestrelUiAlert>
        <KestrelUiAlert v-else-if="dirty" variant="info">{{ t('workflow.saveFirst') }}</KestrelUiAlert>
        <KestrelUiField
          v-if="request.comment !== 'none'"
          v-slot="fieldProps"
          :label="t('workflow.commentLabel')"
          :hint="t(request.comment === 'required' ? 'workflow.commentRequired' : 'workflow.commentOptional')"
          hint-visible
          :error="commentProblem"
          :required="request.comment === 'required'"
        >
          <KestrelUiTextarea v-bind="fieldProps" v-model="comment" :rows="4" />
        </KestrelUiField>
      </template>
    </div>
    <template #footer>
      <KestrelUiDialogCancel :disabled="busy" @cancel="close" />
      <KestrelUiButton v-if="request?.refused" variant="danger-primary" :loading="busy" @click="confirmWithoutInput">{{
        t('workflow.withoutInput')
      }}</KestrelUiButton>
      <KestrelUiButton v-else variant="primary" :loading="busy" @click="confirm">{{
        scheduling ? t('workflow.scheduleConfirm') : (request?.action ?? '')
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .workflow-dialog__result {
    margin: 0;
    color: var(--k-text);
  }
}
</style>
