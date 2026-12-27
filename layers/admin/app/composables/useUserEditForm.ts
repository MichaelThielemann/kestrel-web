import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { User } from '#kestrel-admin/types/api'
import type { UserSnapshot } from '../actions/system'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

export interface RoleOption {
  label: string
  value: string
  badge?: string
  kind?: 'unconfigured' | 'ungrantable'
}

export interface AssignableRoleLists {
  roles: Ref<readonly string[] | null>
  grantable: Ref<readonly string[] | null>
}

export function useUserEditForm(
  user: Ref<User | null>,
  assignable: AssignableRoleLists,
  labels: { notConfigured: () => string; notGrantable: () => string },
) {
  const username = ref('')
  const roles = ref<string[]>([])
  const active = ref(true)
  const password = ref('')
  const passwordConfirm = ref('')
  const error = ref<DisplayText | null>(null)
  const confirmError = ref<string | null>(null)

  watch(
    user,
    (value) => {
      username.value = value?.username ?? ''
      roles.value = [...(value?.roles ?? [])]
      active.value = value?.active ?? true
      password.value = ''
      passwordConfirm.value = ''
      error.value = null
      confirmError.value = null
    },
    { immediate: true },
  )

  const readOnly = computed(() => user.value?._changeable === false)

  const roleOptions = computed<RoleOption[]>(() => {
    const configured = assignable.roles.value
    const grantable = assignable.grantable.value
    const held = user.value?.roles ?? []
    const names = new Set<string>([...(configured ?? []), ...held])
    return [...names]
      .filter((value) => held.includes(value) || (grantable?.includes(value) ?? true))
      .map((value) => {
        const option = { value, label: value }
        if (configured !== null && !configured.includes(value))
          return { ...option, badge: labels.notConfigured(), kind: 'unconfigured' as const }
        if (grantable !== null && !grantable.includes(value))
          return { ...option, badge: labels.notGrantable(), kind: 'ungrantable' as const }
        return option
      })
  })

  const withheld = computed(
    () =>
      assignable.roles.value?.filter(
        (role) => !assignable.grantable.value?.includes(role) && !user.value?.roles.includes(role),
      ) ?? [],
  )

  const snapshot = computed<UserSnapshot>(() => ({
    username: user.value?.username ?? '',
    roles: user.value?.roles ?? [],
    active: user.value?.active ?? true,
  }))

  return {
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
  }
}
