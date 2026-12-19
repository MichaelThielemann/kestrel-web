import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { User } from '#kestrel-admin/types/api'
import type { UserSnapshot } from '../actions/system'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

export interface RoleOption { label: string, value: string, badge?: string }

export function useUserEditForm(user: Ref<User | null>, assignableRoles: Ref<readonly string[] | null>, notConfiguredLabel: () => string) {
  const username = ref('')
  const roles = ref<string[]>([])
  const active = ref(true)
  const password = ref('')
  const passwordConfirm = ref('')
  const error = ref<DisplayText | null>(null)
  const confirmError = ref<string | null>(null)

  watch(user, (value) => {
    username.value = value?.username ?? ''
    roles.value = [...(value?.roles ?? [])]
    active.value = value?.active ?? true
    password.value = ''
    passwordConfirm.value = ''
    error.value = null
    confirmError.value = null
  }, { immediate: true })

  const roleOptions = computed<RoleOption[]>(() => {
    const configured = assignableRoles.value
    const names = new Set<string>([...(configured ?? []), ...(user.value?.roles ?? [])])
    return [...names].map((value) => (configured !== null && !configured.includes(value)
      ? { value, label: value, badge: notConfiguredLabel() }
      : { value, label: value }))
  })

  const snapshot = computed<UserSnapshot>(() => ({
    username: user.value?.username ?? '',
    roles: user.value?.roles ?? [],
    active: user.value?.active ?? true,
  }))

  return { username, roles, active, password, passwordConfirm, error, confirmError, roleOptions, snapshot }
}
