<script setup lang="ts">
import { computed } from 'vue'
import type { AssignableRolesStatus } from '../composables/useAssignableRoles'
import type { RoleOption } from '../composables/useUserEditForm'
import { pluralRule } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  options: RoleOption[]
  status: AssignableRolesStatus
  unavailable: string
  disabled?: boolean
  readOnly?: boolean
  withheld?: string[]
}>()
const roles = defineModel<string[]>({ default: () => [] })

const { t, lang } = useT()
const hint = computed(() => {
  if (props.readOnly) return undefined
  const left = props.withheld ?? []
  if (props.status === 'unavailable') return props.unavailable
  const has = (kind: RoleOption['kind']) => props.options.some((option) => option.kind === kind)
  return [
    t('users.rolesHint'),
    ...(left.length > 0
      ? [t(`users.rolesBeyondHint_${pluralRule(lang.value, left.length)}`, { roles: left.join(', ') })]
      : []),
    ...(has('ungrantable') ? [t('users.roleNotGrantableHint')] : []),
    ...(has('unconfigured') ? [t('users.rolesNotConfiguredHint')] : []),
  ].join(' ')
})
</script>

<template>
  <KestrelUiFieldset :label="t('users.colRoles')" :hint="hint">
    <template #default="f">
      <KestrelUiValueChips v-if="readOnly" :class="f.class" :labels="roles" />
      <KestrelUiCheckboxGroup v-else v-model="roles" :options="options" :disabled="disabled" v-bind="f" />
      <KestrelUiLoadingText v-if="status === 'loading' && !readOnly">{{
        t('users.rolesLoading')
      }}</KestrelUiLoadingText>
      <KestrelUiEmptyText v-else-if="status === 'ready' && !readOnly && options.length === 0">{{
        t('users.rolesNoneGrantable')
      }}</KestrelUiEmptyText>
    </template>
  </KestrelUiFieldset>
</template>
