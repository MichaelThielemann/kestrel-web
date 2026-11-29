<script setup lang="ts">
import { fieldNames, type RestoreConsequence } from '../utils/revision-restore'

const props = defineProps<{
  consequences: readonly RestoreConsequence[]
  fieldLabels: Record<string, string>
}>()

const { t } = useT()

const STATUS_KEYS = {
  offline: 'revisions.consequenceOffline',
  live: 'revisions.consequenceLive',
  republish: 'revisions.consequenceRepublish',
} as const

function describe(consequence: RestoreConsequence): string {
  switch (consequence.kind) {
    case 'status':
      return t(STATUS_KEYS[consequence.change])
    case 'shared':
      return t('revisions.consequenceShared', { fields: fieldNames(consequence.fields, props.fieldLabels).join(', ') })
    case 'address':
    case 'parent':
      return [
        t(consequence.kind === 'address' ? 'revisions.consequenceAddress' : 'revisions.consequenceParent'),
        consequence.allLocales ? t('revisions.consequenceAllLocales') : '',
        consequence.redirect ? t('revisions.consequenceRedirect') : '',
      ].filter(Boolean).join(' ')
  }
}

const lines = computed(() => props.consequences.map((consequence) => ({ key: consequence.kind, text: describe(consequence) })))
</script>

<template>
  <KestrelUiAlert v-if="lines.length" variant="warning">
    <template #title>{{ t('revisions.consequencesTitle') }}</template>
    <ul class="page-history-consequences">
      <li v-for="line in lines" :key="line.key">{{ line.text }}</li>
    </ul>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.page-history-consequences {
  margin: 0;
  padding-inline-start: var(--space-4);
}
</style>
