<script setup lang="ts">
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { isWrongCurrentPassword } from '../utils/login-errors'
import { apiErrorDisplay, outcomeWords } from '#kestrel-admin/utils/api-failure'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useFieldFocus } from '#kestrel-admin/composables/useFieldFocus'
import { useMinPasswordLength } from '#kestrel-admin/composables/useMinPasswordLength'
import { useSubmitGuard } from '#kestrel-admin/composables/useSubmitGuard'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

const open = defineModel<boolean>('open', { default: false })

const { t } = useT()
const { changePassword } = useAuth()
const toast = useToast()

const current = ref('')
const next = ref('')
const confirm = ref('')
const error = ref<DisplayText | null>(null)
const confirmError = ref<string | null>(null)
const currentError = ref<string | null>(null)
const { field: currentField, focus: focusCurrent } = useFieldFocus()
const busy = ref(false)
const { minPasswordLength, settled: limitsSettled, ensure: ensureMinPasswordLength } = useMinPasswordLength()

function reset() {
  current.value = ''
  next.value = ''
  confirm.value = ''
  error.value = null
  confirmError.value = null
  currentError.value = null
}
watch(
  open,
  (v) => {
    if (!v) {
      reset()
      return
    }
    void ensureMinPasswordLength()
  },
  { immediate: true },
)

const guard = useSubmitGuard(busy)
const formId = useId()

watch(current, () => {
  currentError.value = null
})

const submit = guard(async () => {
  error.value = null
  currentError.value = null
  confirmError.value = null
  await ensureMinPasswordLength()
  if (next.value.length < minPasswordLength.value) {
    error.value = t('account.password.tooShort', { n: minPasswordLength.value })
    return
  }
  if (next.value !== confirm.value) {
    confirmError.value = t('password.mismatch')
    return
  }
  busy.value = true
  try {
    await changePassword(current.value, next.value)
    toast.success(t('account.password.success'))
    open.value = false
  } catch (e) {
    if (isWrongCurrentPassword(e)) {
      currentError.value = t('account.password.currentWrong')
      focusCurrent()
    } else {
      error.value = apiErrorDisplay(t, e, t('account.password.failed'), outcomeWords(t, 'passwordChange'))
    }
  } finally {
    busy.value = false
  }
})

const mayClose = useUnsavedInput(() => open.value && `${current.value}${next.value}${confirm.value}` !== '', {
  guard: true,
})
async function close(): Promise<void> {
  if (await mayClose()) open.value = false
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    :title="t('account.password.title')"
    :locked="busy"
    @update:open="(v) => (v ? (open = v) : close())"
  >
    <form :id="formId" class="change-password" @submit.prevent="submit">
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      <KestrelUiField ref="currentField" :label="t('account.password.current')" :error="currentError">
        <template #default="f">
          <KestrelUiTextInput v-model="current" type="password" autocomplete="current-password" v-bind="f" />
        </template>
      </KestrelUiField>
      <KestrelUiField
        :label="t('account.password.new')"
        hint-visible
        :hint="limitsSettled ? t('users.passwordHint', { n: minPasswordLength }) : t('users.passwordHintPending')"
      >
        <template #default="f">
          <KestrelUiTextInput v-model="next" type="password" autocomplete="new-password" v-bind="f" />
        </template>
      </KestrelUiField>
      <KestrelUiField :label="t('password.confirm')" :error="confirmError">
        <template #default="f">
          <KestrelUiTextInput v-model="confirm" type="password" autocomplete="new-password" v-bind="f" />
        </template>
      </KestrelUiField>
    </form>
    <template #footer>
      <KestrelUiDialogCancel :disabled="busy" @cancel="close" />
      <KestrelUiButton variant="primary" type="submit" :form="formId" :loading="busy">{{
        t('common.save')
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.change-password {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
}
</style>
