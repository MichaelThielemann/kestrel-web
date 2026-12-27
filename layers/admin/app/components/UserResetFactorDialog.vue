<script setup lang="ts">
import type { User } from '#kestrel-admin/types/api'
import { userErrorMessage } from '../utils/user-errors'
import { beforeAccountLeave } from '../utils/account-state'
import { enrollmentCodeQuestion } from '../utils/questions'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { failureDisplay, isAnsweredRefusal, outcomeWords } from '#kestrel-admin/utils/api-failure'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { useT } from '#kestrel-admin/composables/useT'
import { isUnworded, type DisplayText } from '#kestrel-admin/utils/display-text'
import { visibleName } from '#kestrel-admin/utils/corrections'

const props = defineProps<{ user: User | null; enrolled: boolean }>()
const emit = defineEmits<{ 'update:user': [User | null]; reset: [] }>()

const { t } = useT()
const deps = useActionDeps()
const busy = ref(false)
const error = ref<DisplayText | null>(null)
const enrollmentCode = ref<string | null>(null)
const errorTone = ref<'warning'>()
const { copy } = useClipboardCopy('users.enrollmentCodeCopied', 'users.enrollmentCodeCopyFailed')
const copied = ref(false)
const ask = useConfirmQuestion()
const open = computed(() => props.user !== null)
const resetsFactor = ref(props.enrolled)
watch(
  () => props.user,
  (user) => {
    if (user !== null) resetsFactor.value = props.enrolled
  },
)
const text = computed(() =>
  resetsFactor.value
    ? ({
        operation: 'resetFactor',
        title: 'users.resetSecondFactorTitle',
        confirm: 'users.resetSecondFactorConfirm',
        action: 'users.resetSecondFactor',
        done: 'users.resetSecondFactorDone',
      } as const)
    : ({
        operation: 'issueEnrollmentCode',
        title: 'users.issueEnrollmentCodeTitle',
        confirm: 'users.issueEnrollmentCodeConfirm',
        action: 'users.issueEnrollmentCode',
        done: 'users.issueEnrollmentCodeDone',
      } as const),
)

const stopReporting = beforeAccountLeave(() =>
  Promise.resolve(
    enrollmentCode.value === null
      ? []
      : [
          {
            kind: 'lost' as const,
            what: t('account.change.enrollmentCode', { name: visibleName(props.user?.username ?? '') }),
            text: enrollmentCode.value,
          },
        ],
  ),
)
onUnmounted(stopReporting)
useUnsavedGuard(
  () => enrollmentCode.value !== null && !copied.value,
  () => enrollmentCodeQuestion(t),
)

function close() {
  error.value = null
  enrollmentCode.value = null
  copied.value = false
  emit('update:user', null)
}

async function requestClose() {
  if (enrollmentCode.value === null || copied.value || (await ask(enrollmentCodeQuestion(t)))) close()
}

async function copyCode(code: string) {
  if (await copy(code)) copied.value = true
}

async function confirm() {
  if (props.user === null) return
  busy.value = true
  error.value = null
  try {
    const answer = await deps.api<{ enrollmentCode: string }>(
      deps.capabilities.route('resetSecondFactor', { id: props.user.id }),
    )
    enrollmentCode.value = answer.enrollmentCode
    deps.toast.success(t(text.value.done))
    emit('reset')
  } catch (e) {
    const err = toApiError(e)
    const said = userErrorMessage(t, text.value.operation, err)
    errorTone.value = isAnsweredRefusal(err) && !isUnworded(said) ? 'warning' : undefined
    error.value = failureDisplay(t, said, { ...err, outcome: outcomeWords(t, 'factorReset') })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    :title="
      t(enrollmentCode === null ? text.title : 'users.enrollmentCodeTitle', { name: visibleName(user?.username ?? '') })
    "
    :persistent="enrollmentCode !== null"
    :locked="busy"
    @update:open="
      (v) => {
        if (!v) requestClose()
      }
    "
  >
    <div class="ui-dialog__stack">
      <KestrelUiAlert v-if="error" :variant="errorTone ?? 'error'"
        ><KestrelUiMessageLines :text="error"
      /></KestrelUiAlert>
      <template v-if="enrollmentCode === null">
        <p>{{ t(text.confirm, { username: visibleName(props.user?.username ?? '') }) }}</p>
      </template>
      <template v-else>
        <p>{{ t('users.enrollmentCodeHint', { username: visibleName(props.user?.username ?? '') }) }}</p>
        <p class="user-reset-factor__code-row">
          <KestrelUiCode class="user-reset-factor__code" plain>{{ enrollmentCode }}</KestrelUiCode>
          <KestrelUiTooltip>
            <KestrelUiButton
              variant="icon"
              icon="copy"
              :aria-label="t('users.enrollmentCodeCopy')"
              @click="copyCode(enrollmentCode)"
            />
            <template #content>{{ t('users.enrollmentCodeCopy') }}</template>
          </KestrelUiTooltip>
        </p>
      </template>
    </div>
    <template #footer>
      <template v-if="enrollmentCode === null">
        <KestrelUiDialogCancel :disabled="busy" @cancel="close" />
        <KestrelUiButton variant="danger-primary" :loading="busy" @click="confirm">{{
          t(text.action)
        }}</KestrelUiButton>
      </template>
      <KestrelUiButton v-else variant="primary" @click="requestClose">{{
        t('users.enrollmentCodeDone')
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .user-reset-factor__code-row {
    display: flex;
    margin: 0;
    align-items: center;
    gap: var(--k-space-6);
  }
  .user-reset-factor__code {
    min-width: 0;
  }
}
</style>
