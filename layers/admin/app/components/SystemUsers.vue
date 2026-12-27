<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { SecondFactorState, SecondFactorStates, User } from '#kestrel-admin/types/api'
import { CREATE_PANEL, type CreatePanel } from '../utils/system-bar'
import { userToggle } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { userRowMenu } from '../utils/user-row-menu'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useT } from '#kestrel-admin/composables/useT'
import { useQueryLink } from '#kestrel-admin/composables/useQueryLink'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'
import { visibleName } from '#kestrel-admin/utils/corrections'

const { t } = useT()
const deps = useActionDeps()
const { identity } = useAuth()
const { seesUserField } = useSeenFields()

const users = ref<User[]>([])
const columns = ref({ roles: true, active: true, created: true })
const factors = ref<ReadonlyMap<string, SecondFactorState> | null>(null)
const factorsExact = ref(true)
const factorsFailure = ref<DisplayText | null>(null)
const loadError = ref<DisplayText | null>(null)
const busyId = ref<string | null>(null)

async function readStates(): Promise<Map<string, SecondFactorState>> {
  return new Map(Object.entries(await deps.api<SecondFactorStates>(deps.capabilities.route('secondFactorStates'))))
}

async function readEnrolled(): Promise<Map<string, SecondFactorState>> {
  return new Map(
    (await deps.api<string[]>(deps.capabilities.route('secondFactorUsers'))).map((id): [string, SecondFactorState] => [
      id,
      'confirmed',
    ]),
  )
}

interface LoadedFactors {
  states: Map<string, SecondFactorState> | null
  exact: boolean
  failure: DisplayText | null
}

async function loadFactors(): Promise<LoadedFactors> {
  const hasStates = deps.capabilities.has('secondFactorStates')
  const hasUsers = deps.capabilities.has('secondFactorUsers')
  let failure: DisplayText | null = null
  const note = (e: unknown) => {
    failure = apiErrorDisplay(t, e, t('users.secondFactorLoadFailed'))
    return null
  }
  if (hasStates) {
    const states = await readStates().catch(note)
    if (states !== null) return { states, exact: true, failure: null }
  }
  if (!hasUsers) return { states: null, exact: true, failure }
  const enrolled = await readEnrolled().catch(note)
  return { states: enrolled, exact: !hasStates, failure: enrolled === null ? failure : null }
}

async function load() {
  try {
    const listed = await deps.api<User[]>(deps.capabilities.route('listUsers'))
    columns.value = {
      roles: seesUserField('roles'),
      active: seesUserField('active'),
      created: seesUserField('createdAt'),
    }
    users.value = listed
    const loaded = await loadFactors()
    factors.value = loaded.states
    factorsExact.value = loaded.exact
    factorsFailure.value = loaded.failure
    loadError.value = null
  } catch (e) {
    loadError.value = apiErrorDisplay(t, e, t('users.loadError'))
  }
}
const panel = ref<{ focusTitle: () => void } | null>(null)
const { reloading, recovered, reload } = useLoadRetry(load, () => loadError.value !== null, panel)
await load()

const newOpen = ref(false)
const createSlot = inject(CREATE_PANEL, null)
const createPanel: CreatePanel = {
  get canCreate() {
    return deps.capabilities.has('createUser')
  },
  openCreate: () => {
    newOpen.value = true
  },
}
onMounted(() => {
  if (createSlot) createSlot.value = createPanel
})
onUnmounted(() => {
  if (createSlot?.value === createPanel) createSlot.value = null
})
const editUser = ref<User | null>(null)
const deleteUser = ref<User | null>(null)
function openLinked(id: string) {
  if (loadError.value !== null) return
  editUser.value = users.value.find((u) => u.id === id) ?? null
  if (editUser.value === null) deps.toast.warning?.(t('users.notFound'))
}
if (deps.capabilities.has('updateUser')) useQueryLink('account', openLinked)
const resetFactorUser = ref<User | null>(null)

function isSelf(u: User) {
  return identity.value?.id === u.id
}
function factorOf(u: User): SecondFactorState {
  return factors.value?.get(u.id) ?? 'none'
}
const factorBadge: Record<SecondFactorState, { variant: 'success' | 'warning' | 'muted'; label: string }> = {
  confirmed: { variant: 'success', label: 'users.secondFactorOn' },
  pending: { variant: 'warning', label: 'users.secondFactorPending' },
  none: { variant: 'muted', label: 'users.secondFactorOff' },
}

function rowMenu(u: User) {
  return userRowMenu(u, {
    self: isSelf(u),
    capabilities: deps.capabilities,
    t,
    ...(factors.value === null ? {} : { secondFactor: factorOf(u) === 'confirmed' }),
  }).filter((item) => item.value !== 'toggle' || columns.value.active)
}

async function toggleActive(u: User) {
  const result = await runAction(userToggle, {
    deps,
    userId: u.id,
    active: u.active,
    ops: {
      setBusy: (on) => {
        busyId.value = on ? u.id : null
      },
      busy: () => busyId.value === u.id,
    },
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
    <KestrelUiLiveStatus :message="recovered" />
    <KestrelUiPanel ref="panel" :title="t('system.tabs.users')" :flush="!loadError" fill>
      <KestrelUiAlert v-if="loadError" variant="error">
        <KestrelUiMessageLines :text="loadError" />
        <template #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="reloading"
            @click="reload"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>

      <template v-else>
        <KestrelUiAlert v-if="factorsFailure" variant="info" band
          ><KestrelUiMessageLines :text="factorsFailure"
        /></KestrelUiAlert>
        <KestrelUiTableScroll :label="t('system.tabs.users')">
          <KestrelUiTable stack class="users__table">
            <template #head>
              <th scope="col">{{ t('users.colUsername') }}</th>
              <th v-if="columns.roles" scope="col">{{ t('users.colRoles') }}</th>
              <th v-if="columns.active" scope="col">{{ t('users.colActive') }}</th>
              <th v-if="factors !== null" scope="col">{{ t('users.colSecondFactor') }}</th>
              <th v-if="columns.created" scope="col">{{ t('users.colCreated') }}</th>
              <th class="ui-table__col--actions" scope="col">
                <span class="ui-table__vh">{{ t('a11y.rowActions') }}</span>
              </th>
            </template>
            <template #body>
              <tr v-for="u in users" :key="u.id">
                <td><KestrelRecordName :name="visibleName(u.username)" file /></td>
                <td v-if="columns.roles"><KestrelUiEmptyText as="span" :value="u.roles.join(', ')" /></td>
                <td v-if="columns.active">
                  <KestrelUiBadge dot :variant="u.active ? 'success' : 'muted'">{{
                    u.active ? t('users.active') : t('users.inactive')
                  }}</KestrelUiBadge>
                </td>
                <td v-if="factors !== null">
                  <KestrelUiBadge
                    v-if="factorsExact || factorOf(u) === 'confirmed'"
                    dot
                    :variant="factorBadge[factorOf(u)].variant"
                    >{{ t(factorBadge[factorOf(u)].label) }}</KestrelUiBadge
                  >
                  <KestrelUiBadge v-else variant="muted">{{ t('users.secondFactorUnknown') }}</KestrelUiBadge>
                </td>
                <td v-if="columns.created" class="ui-table__cell--meta">
                  <span class="users__date">{{ formatDateTime(u.createdAt) }}</span>
                </td>
                <td class="ui-table__col--actions">
                  <div class="ui-table__actions">
                    <KestrelUiActionMenu
                      :items="rowMenu(u)"
                      :label="t('users.rowActions', { username: visibleName(u.username) })"
                      :disabled="busyId === u.id"
                      @select="(action) => onSelect(u, action)"
                    />
                  </div>
                </td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </template>
    </KestrelUiPanel>

    <KestrelUserNewDialog v-model:open="newOpen" @created="load" />
    <KestrelUserEditDialog
      :user="editUser"
      :self="editUser !== null && isSelf(editUser)"
      @update:user="editUser = $event"
      @saved="load"
    />
    <KestrelUserResetFactorDialog
      :user="resetFactorUser"
      :enrolled="resetFactorUser !== null && factorOf(resetFactorUser) === 'confirmed'"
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
  .users__table .record-name {
    overflow-wrap: break-word;
  }

  .users {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;

    &__date {
      white-space: nowrap;

      @media (max-width: 40rem) {
        white-space: normal;
      }
    }
  }
}
</style>
