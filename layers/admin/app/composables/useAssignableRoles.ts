import { ref } from 'vue'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'

function isRoleList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

export type AssignableRolesStatus = 'loading' | 'ready' | 'unavailable'

/**
 * The configured role names, and in `grantable` those the caller may give to an account; an answer that does not
 * say counts every configured role as grantable. Both stay `null` and `status` becomes `unavailable` when the
 * caller's schema has no `listAssignableRoles` capability or the request fails.
 */
export function useAssignableRoles() {
  const deps = useActionDeps()
  const roles = ref<string[] | null>(null)
  const grantable = ref<string[] | null>(null)
  const status = ref<AssignableRolesStatus>('loading')

  async function load(): Promise<void> {
    roles.value = null
    grantable.value = null
    status.value = 'loading'
    if (!deps.capabilities.has('listAssignableRoles')) {
      status.value = 'unavailable'
      return
    }
    try {
      const answer = await deps.api<{ roles?: unknown; grantableRoles?: unknown }>(
        deps.capabilities.route('listAssignableRoles'),
      )
      roles.value = isRoleList(answer.roles) ? answer.roles : null
      grantable.value = isRoleList(answer.grantableRoles) ? answer.grantableRoles : roles.value
    } catch {
      roles.value = null
    }
    status.value = roles.value === null ? 'unavailable' : 'ready'
  }

  return { roles, grantable, status, load }
}
