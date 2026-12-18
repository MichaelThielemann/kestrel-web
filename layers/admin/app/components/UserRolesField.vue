<script setup lang="ts">
import { computed } from 'vue'
import type { AssignableRolesStatus } from '../composables/useAssignableRoles'
import { useT } from '#kestrel-admin/composables/useT'

interface UserRoleOption { label: string, value: string, badge?: string }

const props = defineProps<{
  options: UserRoleOption[]
  status: AssignableRolesStatus
  unavailable: string
  disabled?: boolean
}>()
const roles = defineModel<string[]>({ default: () => [] })

const { t } = useT()
const hint = computed(() => {
  if (props.status === 'unavailable') return props.unavailable
  const notConfigured = props.options.some((option) => option.badge !== undefined)
  return notConfigured ? `${t('users.rolesHint')} ${t('users.rolesNotConfiguredHint')}` : t('users.rolesHint')
})
</script>

<template>
  <KestrelUiFieldset :label="t('users.colRoles')" :hint="hint">
    <template #default="f">
      <KestrelUiCheckboxGroup v-model="roles" :options="options" :disabled="disabled" v-bind="f" />
      <p v-if="status === 'loading'" class="user-roles__loading" role="status">
        <KestrelUiSpinner :size="14" />
        {{ t('users.rolesLoading') }}
      </p>
    </template>
  </KestrelUiFieldset>
</template>

<style lang="scss" scoped>
.user-roles__loading {
  display: flex;
  align-items: center;
  gap: var(--k-space-6);
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  color: var(--k-text-secondary);
}
</style>
