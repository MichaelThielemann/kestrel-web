<script setup lang="ts">
import { userCreate } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ created: [] }>()

const { t } = useT()
const deps = useActionDeps()

const username = ref('')
const password = ref('')
const passwordConfirm = ref('')
const roles = ref<string[]>([])
const error = ref<string | null>(null)
const confirmError = ref<string | null>(null)
const busy = ref(false)

const { roles: assignableRoles, status: rolesStatus, load: loadRoles } = useAssignableRoles()
const { minPasswordLength, ensure: ensureMinPasswordLength } = useMinPasswordLength()
const roleOptions = computed(() => (assignableRoles.value ?? []).map((value) => ({ value, label: value })))

function reset() {
  username.value = ''
  password.value = ''
  passwordConfirm.value = ''
  roles.value = []
  error.value = null
  confirmError.value = null
}
watch(open, (v) => {
  if (!v) { reset(); return }
  void loadRoles()
  void ensureMinPasswordLength()
}, { immediate: true })

async function submit() {
  confirmError.value = null
  await ensureMinPasswordLength()
  if (password.value !== passwordConfirm.value) { confirmError.value = t('password.mismatch'); return }
  const r = await runAction(userCreate, {
    deps,
    username: username.value,
    password: password.value,
    passwordConfirm: passwordConfirm.value,
    roles: roles.value,
    minPasswordLength: minPasswordLength.value,
    ops: { setBusy: (on) => { busy.value = on }, busy: () => busy.value, setError: (m) => { error.value = m } },
    refresh: () => emit('created'),
  })
  toastUnexpected(deps, r)
  if (r.ok) open.value = false
}
</script>

<template>
  <KestrelUiDialog :open="open" :title="t('users.new')" @update:open="(v) => (open = v)">
    <form class="user-new" @submit.prevent="submit">
      <KestrelUiAlert v-if="error" variant="error">{{ error }}</KestrelUiAlert>
      <KestrelUiField :label="t('users.colUsername')">
        <template #default="f">
          <KestrelUiTextInput v-model="username" autocomplete="username" v-bind="f" />
        </template>
      </KestrelUiField>
      <KestrelUiField :label="t('login.password')" :hint="t('users.passwordHint', { n: minPasswordLength })">
        <template #default="f">
          <KestrelUiTextInput v-model="password" type="password" autocomplete="new-password" v-bind="f" />
        </template>
      </KestrelUiField>
      <KestrelUiField :label="t('password.confirm')" :error="confirmError">
        <template #default="f">
          <KestrelUiTextInput v-model="passwordConfirm" type="password" autocomplete="new-password" v-bind="f" />
        </template>
      </KestrelUiField>
      <KestrelUiFieldset :label="t('users.colRoles')" :hint="rolesStatus === 'unavailable' ? t('users.rolesUnavailable') : t('users.rolesHint')">
        <template #default="f">
          <KestrelUiCheckboxGroup v-model="roles" :options="roleOptions" v-bind="f" />
        </template>
      </KestrelUiFieldset>
    </form>
    <template #footer>
      <KestrelUiButton variant="ghost" :disabled="busy" @click="open = false">{{ t('common.cancel') }}</KestrelUiButton>
      <KestrelUiButton variant="primary" :loading="busy" @click="submit">{{ t('common.create') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.user-new {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
</style>
