<script setup lang="ts">
import { correctName } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { userCreate } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAssignableRoles } from '#kestrel-admin/composables/useAssignableRoles'
import { useCorrectedInput } from '#kestrel-admin/composables/useCorrectedInput'
import { useFieldFocus } from '#kestrel-admin/composables/useFieldFocus'
import { useLengthLimit } from '#kestrel-admin/composables/useLengthLimit'
import { useMinPasswordLength } from '#kestrel-admin/composables/useMinPasswordLength'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { useSubmitGuard } from '#kestrel-admin/composables/useSubmitGuard'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ created: [] }>()

const { t } = useT()
const deps = useActionDeps()
const { seesUserField } = useSeenFields()

const username = ref('')
const password = ref('')
const passwordConfirm = ref('')
const roles = ref<string[]>([])
const error = ref<DisplayText | null>(null)
const usernameError = ref<string | null>(null)
const { field: usernameField, focus: focusUsername } = useFieldFocus()
const {
  note: usernameNote,
  leave: leaveUsername,
  settle: settleUsername,
  clear: clearUsernameNote,
} = useCorrectedInput(username, { correct: correctName })
const { counter: usernameCounter, error: usernameTooLong } = useLengthLimit({
  kind: 'username',
  value: () => correctName(username.value).value,
})
const confirmError = ref<string | null>(null)
const busy = ref(false)
const errorTone = ref<'warning'>()

const { roles: assignableRoles, grantable: grantableRoles, status: rolesStatus, load: loadRoles } = useAssignableRoles()
const { minPasswordLength, settled: limitsSettled, ensure: ensureMinPasswordLength } = useMinPasswordLength()
const roleOptions = computed(() => (grantableRoles.value ?? []).map((value) => ({ value, label: value })))
const rolesWithheld = computed(
  () => assignableRoles.value?.filter((role) => !grantableRoles.value?.includes(role)) ?? [],
)

function reset() {
  username.value = ''
  password.value = ''
  passwordConfirm.value = ''
  roles.value = []
  error.value = null
  usernameError.value = null
  confirmError.value = null
  clearUsernameNote()
}
watch(
  open,
  (v) => {
    if (!v) {
      reset()
      return
    }
    void loadRoles()
    void ensureMinPasswordLength()
  },
  { immediate: true },
)

const guard = useSubmitGuard(busy)
const formId = useId()

watch(username, () => {
  usernameError.value = null
})

const submit = guard(async () => {
  confirmError.value = null
  usernameError.value = null
  const corrected = settleUsername()
  await ensureMinPasswordLength()
  if (password.value !== passwordConfirm.value) {
    confirmError.value = t('password.mismatch')
    return
  }
  const r = await runAction(userCreate, {
    deps,
    username: username.value,
    ...(corrected === undefined ? {} : { corrected }),
    password: password.value,
    passwordConfirm: passwordConfirm.value,
    ...(seesUserField('roles') && roles.value.length > 0 ? { roles: roles.value } : {}),
    minPasswordLength: minPasswordLength.value,
    fieldError: (_field, message) => {
      usernameError.value = message
      focusUsername()
    },
    ops: {
      setBusy: (on) => {
        busy.value = on
      },
      busy: () => busy.value,
      setError: (m, tone) => {
        error.value = m
        errorTone.value = tone
      },
    },
    refresh: () => emit('created'),
  })
  toastUnexpected(deps, r)
  if (r.ok) open.value = false
})

const mayClose = useUnsavedInput(
  () => open.value && (`${username.value}${password.value}${passwordConfirm.value}` !== '' || roles.value.length > 0),
  { guard: true },
)
async function close(): Promise<void> {
  if (await mayClose()) open.value = false
}
</script>

<template>
  <KestrelUiDialog :open="open" :title="t('users.new')" :locked="busy" @update:open="(v) => (v ? (open = v) : close())">
    <form :id="formId" class="user-new" novalidate @submit.prevent="submit">
      <KestrelUiAlert v-if="error" :variant="errorTone ?? 'error'"
        ><KestrelUiMessageLines :text="error"
      /></KestrelUiAlert>
      <KestrelUiField
        ref="usernameField"
        :label="t('users.colUsername')"
        :error="usernameTooLong ?? usernameError"
        :note="usernameNote"
        :counter="usernameCounter"
        :counter-warning="usernameTooLong !== null"
        required
      >
        <template #default="f">
          <KestrelUiTextInput
            v-model="username"
            autocomplete="username"
            autocapitalize="none"
            autocorrect="off"
            spellcheck="false"
            v-bind="f"
            @change="leaveUsername"
          />
        </template>
      </KestrelUiField>
      <KestrelUiField
        :label="t('login.password')"
        required
        hint-visible
        :hint="limitsSettled ? t('users.passwordHint', { n: minPasswordLength }) : t('users.passwordHintPending')"
      >
        <template #default="f">
          <KestrelUiTextInput v-model="password" type="password" autocomplete="new-password" v-bind="f" />
        </template>
      </KestrelUiField>
      <KestrelUiField :label="t('password.confirm')" :error="confirmError" required>
        <template #default="f">
          <KestrelUiTextInput v-model="passwordConfirm" type="password" autocomplete="new-password" v-bind="f" />
        </template>
      </KestrelUiField>
      <KestrelUserRolesField
        v-if="seesUserField('roles')"
        v-model="roles"
        :options="roleOptions"
        :status="rolesStatus"
        :unavailable="t('users.rolesUnavailableNew')"
        :withheld="rolesWithheld"
      />
    </form>
    <template #footer>
      <KestrelUiDialogCancel :disabled="busy" @cancel="close" />
      <KestrelUiButton variant="primary" type="submit" :form="formId" :loading="busy">{{
        t('common.create')
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.user-new {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
}
</style>
