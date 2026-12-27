<script setup lang="ts">
import { correctName } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { computed, ref, toRef, watch } from 'vue'
import type { User } from '#kestrel-admin/types/api'
import { userUpdate } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAssignableRoles } from '#kestrel-admin/composables/useAssignableRoles'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useCorrectedInput } from '#kestrel-admin/composables/useCorrectedInput'
import { useFieldFocus } from '#kestrel-admin/composables/useFieldFocus'
import { useLengthLimit } from '#kestrel-admin/composables/useLengthLimit'
import { useMinPasswordLength } from '#kestrel-admin/composables/useMinPasswordLength'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { useSubmitGuard } from '#kestrel-admin/composables/useSubmitGuard'
import { useT } from '#kestrel-admin/composables/useT'
import { useUserEditForm } from '#kestrel-admin/composables/useUserEditForm'

const props = withDefaults(defineProps<{ user: User | null; self?: boolean }>(), { self: false })
const emit = defineEmits<{ 'update:user': [User | null]; saved: [] }>()

const { t } = useT()
const deps = useActionDeps()
const auth = useAuth()
const { seesUserField } = useSeenFields()

const { roles: assignableRoles, grantable: grantableRoles, status: rolesStatus, load: loadRoles } = useAssignableRoles()
const { minPasswordLength, settled: limitsSettled, ensure: ensureMinPasswordLength } = useMinPasswordLength()
const {
  username,
  roles,
  active,
  password,
  passwordConfirm,
  error,
  confirmError,
  readOnly,
  roleOptions,
  withheld,
  snapshot,
} = useUserEditForm(
  toRef(props, 'user'),
  { roles: assignableRoles, grantable: grantableRoles },
  { notConfigured: () => t('users.rolesNotConfigured'), notGrantable: () => t('users.roleNotGrantable') },
)

const {
  note: usernameNote,
  leave: leaveUsername,
  settle: settleUsername,
  clear: clearUsernameNote,
} = useCorrectedInput(username, { correct: correctName, stored: () => snapshot.value.username })
const { counter: usernameCounter, error: usernameTooLong } = useLengthLimit({
  kind: 'username',
  value: () => (username.value === snapshot.value.username ? username.value : correctName(username.value).value),
  held: () => snapshot.value.username,
})
const busy = ref(false)
const errorTone = ref<'warning'>()
const usernameError = ref<string | null>(null)
const { field: usernameField, focus: focusUsername } = useFieldFocus()
const open = computed(() => props.user !== null)
watch(
  open,
  (v) => {
    clearUsernameNote()
    if (!v) return
    void loadRoles()
    if (!readOnly.value) void ensureMinPasswordLength()
  },
  { immediate: true },
)

function close() {
  emit('update:user', null)
}

const guard = useSubmitGuard(busy)
const formId = useId()

watch(username, () => {
  usernameError.value = null
})

const submit = guard(async () => {
  if (readOnly.value) return
  confirmError.value = null
  usernameError.value = null
  const corrected = settleUsername()
  await ensureMinPasswordLength()
  if (password.value !== passwordConfirm.value) {
    confirmError.value = t('password.mismatch')
    return
  }
  const result = await runAction(userUpdate, {
    deps,
    userId: props.user?.id ?? '',
    username: username.value,
    ...(corrected === undefined ? {} : { corrected }),
    roles: roles.value,
    active: active.value,
    password: password.value,
    passwordConfirm: passwordConfirm.value,
    minPasswordLength: minPasswordLength.value,
    fieldError: (_field, message) => {
      usernameError.value = message
      focusUsername()
    },
    initial: snapshot.value,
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
    refresh: () => emit('saved'),
  })
  toastUnexpected(deps, result)
  if (!result.ok) return
  if (props.self) await auth.refreshAccess()
  close()
})

const mayClose = useUnsavedInput(
  () =>
    open.value &&
    (`${password.value}${passwordConfirm.value}` !== '' ||
      username.value !== snapshot.value.username ||
      active.value !== snapshot.value.active ||
      roles.value.join() !== snapshot.value.roles.join()),
  { guard: true },
)
async function requestClose(): Promise<void> {
  if (await mayClose()) close()
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    :title="t(readOnly ? 'users.view' : 'users.edit')"
    :locked="busy"
    @update:open="
      (v) => {
        if (!v) requestClose()
      }
    "
  >
    <form :id="formId" class="user-edit" @submit.prevent="submit">
      <KestrelUiAlert v-if="error" :variant="errorTone ?? 'error'"
        ><KestrelUiMessageLines :text="error"
      /></KestrelUiAlert>
      <KestrelUiAlert v-if="readOnly">{{ t('users.viewOnly') }}</KestrelUiAlert>

      <KestrelUiField
        v-if="seesUserField('username')"
        ref="usernameField"
        :label="t('users.colUsername')"
        :error="usernameTooLong ?? usernameError"
        :note="usernameNote"
        :counter="readOnly ? undefined : usernameCounter"
        :counter-warning="usernameTooLong !== null"
      >
        <template #default="f">
          <KestrelUiTextInput
            v-model="username"
            :readonly="readOnly"
            autocomplete="username"
            autocapitalize="none"
            autocorrect="off"
            spellcheck="false"
            v-bind="f"
            @change="leaveUsername"
          />
        </template>
      </KestrelUiField>

      <KestrelUserRolesField
        v-if="seesUserField('roles')"
        v-model="roles"
        :options="roleOptions"
        :status="rolesStatus"
        :unavailable="t('users.rolesUnavailable')"
        :disabled="busy"
        :read-only="readOnly"
        :withheld="withheld"
      />

      <KestrelUiFieldset v-if="readOnly && seesUserField('active')" :label="t('users.accountActive')">
        <template #default="f">
          <KestrelUiValueChips :class="f.class" :labels="[t(active ? 'field.boolean.yes' : 'field.boolean.no')]" />
        </template>
      </KestrelUiFieldset>
      <KestrelUiField
        v-else-if="seesUserField('active') && deps.capabilities.has(active ? 'deactivateUser' : 'activateUser')"
        :hint="self ? t('users.selfActiveHint') : undefined"
      >
        <template #default="f">
          <KestrelUiCheckbox v-model="active" :label="t('users.accountActive')" :disabled="busy || self" v-bind="f" />
        </template>
      </KestrelUiField>

      <template v-if="!readOnly && deps.capabilities.has('setPassword')">
        <KestrelUiField
          :label="t('users.newPassword')"
          hint-visible
          :hint="
            limitsSettled
              ? t('users.passwordOptionalHint', { n: minPasswordLength })
              : t('users.passwordOptionalHintPending')
          "
        >
          <template #default="f">
            <KestrelUiTextInput v-model="password" type="password" autocomplete="new-password" v-bind="f" />
          </template>
        </KestrelUiField>
        <KestrelUiField :label="t('password.confirm')" :error="confirmError">
          <template #default="f">
            <KestrelUiTextInput v-model="passwordConfirm" type="password" autocomplete="new-password" v-bind="f" />
          </template>
        </KestrelUiField>
      </template>
    </form>
    <template #footer>
      <KestrelUiDialogCancel v-if="readOnly" alone :label="t('common.close')" @cancel="requestClose" />
      <template v-else>
        <KestrelUiDialogCancel :disabled="busy" @cancel="requestClose" />
        <KestrelUiButton variant="primary" type="submit" :form="formId" :loading="busy">{{
          t('common.save')
        }}</KestrelUiButton>
      </template>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.user-edit {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
}
</style>
