<script setup lang="ts">
import { fieldNames, type RestoreConsequence } from '../utils/revision-restore'

const props = defineProps<{
  consequences: readonly RestoreConsequence[]
  fieldLabels: Record<string, string>
}>()

const { t } = useT()

function describe(consequence: RestoreConsequence): string {
  switch (consequence.kind) {
    case 'status': {
      const { change, allLocales } = consequence
      if (change === 'republish') return t('revisions.consequenceRepublish')
      if (change === 'live') return t(allLocales ? 'revisions.consequenceLiveAll' : 'revisions.consequenceLive')
      const offline = t(allLocales ? 'revisions.consequenceOfflineAll' : 'revisions.consequenceOffline')
      return consequence.files ? `${offline} ${t('revisions.consequenceFiles')}` : offline
    }
    case 'shared':
      return t('revisions.consequenceShared', { fields: fieldNames(consequence.fields, props.fieldLabels).join(', ') })
    case 'address':
      return t(consequence.allLocales ? 'revisions.consequenceAddressAll' : 'revisions.consequenceAddress', { from: consequence.from, to: consequence.to })
    case 'parent':
      return consequence.allLocales ? `${t('revisions.consequenceParent')} ${t('revisions.consequenceAllLocales')}` : t('revisions.consequenceParent')
  }
}

const lines = computed(() => {
  const list = props.consequences.map((consequence) => ({ key: consequence.kind, text: describe(consequence) }))
  const redirect = props.consequences.some((consequence) => (consequence.kind === 'address' || consequence.kind === 'parent') && consequence.redirect)
  return redirect ? [...list, { key: 'redirect', text: t('revisions.consequenceRedirect') }] : list
})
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
