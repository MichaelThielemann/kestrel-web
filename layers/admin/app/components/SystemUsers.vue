<script setup lang="ts">
import type { User } from '#kestrel-admin/types/api'
import { CREATE_PANEL, type CreatePanel } from '../utils/system-bar'
import { userToggle } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { userRowMenu } from '../utils/user-row-menu'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const deps = useActionDeps()
const { identity } = useAuth()

const users = ref<User[]>([])
const enrolled = ref<ReadonlySet<string> | null>(null)
const loadError = ref<string | null>(null)
const busyId = ref<string | null>(null)

async function load() {
  loadError.value = null
  try {
    users.value = await deps.api<User[]>(deps.capabilities.route('listUsers'))
    enrolled.value = deps.capabilities.has('secondFactorUsers') ? new Set(await deps.api<string[]>(deps.capabilities.route('secondFactorUsers'))) : null
  } catch (e) { loadError.value = apiErrorText(t, e, t('users.loadError')) }
}
await load()

const newOpen = ref(false)
const createSlot = inject(CREATE_PANEL, null)
const createPanel: CreatePanel = {
  get canCreate() { return deps.capabilities.has('createUser') },
  openCreate: () => { newOpen.value = true },
}
onMounted(() => { if (createSlot) createSlot.value = createPanel })
onUnmounted(() => { if (createSlot?.value === createPanel) createSlot.value = null })
const editUser = ref<User | null>(null)
const deleteUser = ref<User | null>(null)
const resetFactorUser = ref<User | null>(null)

function isSelf(u: User) { return identity.value?.id === u.id }

function rowMenu(u: User) {
  return userRowMenu(u, { self: isSelf(u), capabilities: deps.capabilities, t, ...(enrolled.value === null ? {} : { secondFactor: enrolled.value.has(u.id) }) })
}

async function toggleActive(u: User) {
  const result = await runAction(userToggle, {
    deps,
    userId: u.id,
    active: u.active,
    ops: { setBusy: (on) => { busyId.value = on ? u.id : null }, busy: () => busyId.value === u.id },
    refresh: load,
  })
  toastUnexpected(deps, result)
}

function onSelect(u: User, action: string) {
  if (action === 'edit') editUser.value = u
  if (action === 'delete') deleteUser.value = u
  if (action === 'resetFactor') resetFactorUser.value = u
  if (action === 'toggle') void toggleActive(u)
}

const { formatDateTime } = useAdminFormat()
</script>

<template>
  <section class="users">
    <KestrelUiAlert v-if="loadError" variant="error"><KestrelUiMessageLines :text="loadError" /></KestrelUiAlert>

    <KestrelUiTable v-else stack class="users__table">
      <template #head>
        <th scope="col">{{ t('users.colUsername') }}</th>
        <th scope="col">{{ t('users.colRoles') }}</th>
        <th scope="col">{{ t('users.colActive') }}</th>
        <th v-if="enrolled !== null" scope="col">{{ t('users.colSecondFactor') }}</th>
        <th scope="col">{{ t('users.colCreated') }}</th>
        <th class="ui-table__col--actions" scope="col"><span class="ui-table__vh">{{ t('a11y.rowActions') }}</span></th>
      </template>
      <template #body>
        <tr v-for="u in users" :key="u.id">
          <td>{{ u.username }}</td>
          <td>{{ u.roles.join(', ') || '—' }}</td>
          <td><KestrelUiBadge dot :variant="u.active ? 'success' : 'muted'">{{ u.active ? t('users.active') : t('users.inactive') }}</KestrelUiBadge></td>
          <td v-if="enrolled !== null"><KestrelUiBadge dot :variant="enrolled.has(u.id) ? 'success' : 'muted'">{{ enrolled.has(u.id) ? t('users.secondFactorOn') : t('users.secondFactorOff') }}</KestrelUiBadge></td>
          <td><span class="users__date">{{ formatDateTime(u.createdAt) }}</span></td>
          <td class="ui-table__col--actions">
            <div class="ui-table__actions">
              <KestrelUiActionMenu
                :items="rowMenu(u)"
                :label="t('users.rowActions', { username: u.username })"
                :disabled="busyId === u.id"
                trigger-class="ui-button--icon ui-button--icon-sm"
                @select="(action) => onSelect(u, action)"
              ><KestrelUiIcon name="more-horizontal" :size="15" /></KestrelUiActionMenu>
            </div>
          </td>
        </tr>
      </template>
    </KestrelUiTable>

    <KestrelUserNewDialog v-model:open="newOpen" @created="load" />
    <KestrelUserEditDialog
      :user="editUser"
      :self="editUser !== null && isSelf(editUser)"
      @update:user="editUser = $event"
      @saved="load"
    />
    <KestrelUserResetFactorDialog
      :user="resetFactorUser"
      :enrolled="resetFactorUser !== null && enrolled?.has(resetFactorUser.id) === true"
      @update:user="resetFactorUser = $event"
      @reset="load"
    />
    <KestrelUserDeleteDialog
      :user="deleteUser"
      :users="users"
      :self="deleteUser !== null && isSelf(deleteUser)"
      @update:user="deleteUser = $event"
      @deleted="load"
    />
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .users {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;

    &__date {
      white-space: nowrap;
    }

    &__bar {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: var(--k-space-8);
    }
  }
}
</style>
