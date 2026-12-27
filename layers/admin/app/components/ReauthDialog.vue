<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { isWrongPassword, reauthErrorMessage } from '../utils/login-errors'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useFieldFocus } from '#kestrel-admin/composables/useFieldFocus'
import { useReauth } from '#kestrel-admin/composables/useReauth'
import { useSubmitGuard } from '#kestrel-admin/composables/useSubmitGuard'
import { useT } from '#kestrel-admin/composables/useT'
const { t } = useT()
const reauth = useReauth()
const api = useAdminApi()
const capabilities = useCapabilities()

const password = ref('')
const error = ref<DisplayText | null>(null)
const passwordError = ref<string | null>(null)
const { field: passwordField, focus: focusPassword } = useFieldFocus()
const busy = ref(false)

const stopReset = watch(reauth.open, (open) => {
  if (!open) {
    password.value = ''
    error.value = null
    passwordError.value = null
  }
})
onUnmounted(() => stopReset())

const guard = useSubmitGuard(busy)
const formId = useId()

watch(password, () => {
  passwordError.value = null
})

const submit = guard(async () => {
  error.value = null
  passwordError.value = null
  if (password.value === '') {
    passwordError.value = t('reauth.required')
    focusPassword()
    return
  }
  busy.value = true
  try {
    await api(capabilities.route('confirmPassword'), { body: { password: password.value }, changesNothing: true })
    reauth.settle(true)
  } catch (e) {
    if (isWrongPassword(e)) {
      passwordError.value = t('reauth.wrong')
      focusPassword()
    } else {
      error.value = reauthErrorMessage(t, e)
    }
  } finally {
    busy.value = false
  }
})

function onOpenAutoFocus(e: Event) {
  e.preventDefault()
  focusPassword()
}

function onOpen(open: boolean) {
  if (!open) reauth.settle(false)
}
</script>

<template>
  <KestrelUiDialog
    :open="reauth.open.value"
    :title="t('reauth.title')"
    nested
    session
    :locked="busy"
    @update:open="onOpen"
    @open-auto-focus="onOpenAutoFocus"
  >
    <form :id="formId" class="reauth" @submit.prevent="submit">
      <p class="reauth__intro">{{ t('reauth.intro') }}</p>
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      <KestrelUiField ref="passwordField" :label="t('reauth.password')" :error="passwordError">
        <template #default="f">
          <KestrelUiTextInput v-model="password" type="password" autocomplete="current-password" v-bind="f" />
        </template>
      </KestrelUiField>
    </form>
    <template #footer>
      <KestrelUiDialogCancel :disabled="busy" @cancel="reauth.settle(false)" />
      <KestrelUiButton variant="primary" type="submit" :form="formId" :loading="busy">{{
        t('reauth.confirm')
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.reauth {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
}

.reauth__intro {
  margin: 0;
}
</style>
