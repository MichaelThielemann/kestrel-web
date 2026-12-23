<script setup lang="ts">
import type { User } from '#kestrel-admin/types/api'
import { userErrorMessage } from '../utils/user-errors'
import { beforeAccountLeave } from '../utils/account-state'
import { failureDisplay } from '#kestrel-admin/utils/api-failure'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { useFieldFocus } from '#kestrel-admin/composables/useFieldFocus'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{ user: User | null; enrolled: boolean }>()
const emit = defineEmits<{ 'update:user': [User | null], reset: [] }>()

const { t } = useT()
const deps = useActionDeps()
const busy = ref(false)
const error = ref<DisplayText | null>(null)
const enrollmentCode = ref<string | null>(null)
const { copy } = useClipboardCopy('users.enrollmentCodeCopied', 'users.enrollmentCodeCopyFailed')
const copied = ref(false)
const lossWarning = ref(false)
const { field: backButton, focus: focusBack } = useFieldFocus('button')
const open = computed(() => props.user !== null)
const resetsFactor = ref(props.enrolled)
watch(() => props.user, (user) => { if (user !== null) resetsFactor.value = props.enrolled })
const text = computed(() => resetsFactor.value
  ? { operation: 'resetFactor', title: 'users.resetSecondFactorTitle', confirm: 'users.resetSecondFactorConfirm', action: 'users.resetSecondFactor', done: 'users.resetSecondFactorDone' } as const
  : { operation: 'issueEnrollmentCode', title: 'users.issueEnrollmentCodeTitle', confirm: 'users.issueEnrollmentCodeConfirm', action: 'users.issueEnrollmentCode', done: 'users.issueEnrollmentCodeDone' } as const)

const stopReporting = beforeAccountLeave(() => Promise.resolve(enrollmentCode.value === null
  ? []
  : [{ kind: 'lost' as const, what: t('account.change.enrollmentCode', { name: props.user?.username ?? '' }), text: enrollmentCode.value }]))
onUnmounted(stopReporting)

function close() {
  error.value = null
  enrollmentCode.value = null
  copied.value = false
  lossWarning.value = false
  emit('update:user', null)
}

function requestClose() {
  if (enrollmentCode.value === null || copied.value) {
    close()
    return
  }
  lossWarning.value = true
  focusBack()
}

function backToCode() {
  lossWarning.value = false
}

async function copyCode(code: string) {
  if (await copy(code)) copied.value = true
}

async function confirm() {
  if (props.user === null) return
  busy.value = true
  error.value = null
  try {
    const answer = await deps.api<{ enrollmentCode: string }>(deps.capabilities.route('resetSecondFactor', { id: props.user.id }))
    enrollmentCode.value = answer.enrollmentCode
    deps.toast.success(t(text.value.done))
    emit('reset')
  } catch (e) {
    const err = toApiError(e)
    error.value = failureDisplay(t, userErrorMessage(t, text.value.operation, err), err)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <KestrelUiDialog :open="open" :title="t(text.title)" :persistent="enrollmentCode !== null" :locked="busy" @update:open="(v) => { if (!v) requestClose() }">
    <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    <template v-if="enrollmentCode === null">
      <p>{{ t(text.confirm, { username: props.user?.username ?? '' }) }}</p>
    </template>
    <KestrelUiAlert v-else-if="lossWarning" variant="warning">{{ t('users.enrollmentCodeLossWarning') }}</KestrelUiAlert>
    <template v-else>
      <p>{{ t('users.enrollmentCodeHint', { username: props.user?.username ?? '' }) }}</p>
      <p class="user-reset-factor__code-row">
        <code class="user-reset-factor__code">{{ enrollmentCode }}</code>
        <KestrelUiTooltip>
          <KestrelUiButton variant="icon" icon="copy" :aria-label="t('users.enrollmentCodeCopy')" @click="copyCode(enrollmentCode)" />
          <template #content>{{ t('users.enrollmentCodeCopy') }}</template>
        </KestrelUiTooltip>
      </p>
    </template>
    <template #footer>
      <template v-if="enrollmentCode === null">
        <KestrelUiButton variant="ghost" :disabled="busy" @click="close">{{ t('common.cancel') }}</KestrelUiButton>
        <KestrelUiButton variant="danger-primary" :loading="busy" @click="confirm">{{ t(text.action) }}</KestrelUiButton>
      </template>
      <template v-else-if="lossWarning">
        <KestrelUiButton variant="danger-ghost" @click="close">{{ t('users.enrollmentCodeCloseWithout') }}</KestrelUiButton>
        <KestrelUiButton ref="backButton" variant="primary" @click="backToCode">{{ t('users.enrollmentCodeBack') }}</KestrelUiButton>
      </template>
      <KestrelUiButton v-else variant="primary" @click="requestClose">{{ t('users.enrollmentCodeDone') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .user-reset-factor__code-row {
    display: flex;
    align-items: center;
    gap: var(--k-space-6);
  }
  .user-reset-factor__code {
    min-width: 0;
    font-family: var(--k-font-mono);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    word-break: break-all;
  }
}
</style>
