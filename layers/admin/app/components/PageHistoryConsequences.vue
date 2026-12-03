<script setup lang="ts">
import { fieldNames, type RestoreConsequence } from '../utils/revision-restore'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  consequences: readonly RestoreConsequence[]
  fieldLabels: Record<string, string>
}>()

const { t } = useT()

interface Part { text: string, path: boolean }

const PATH_MARK = '\u0001'

function plain(text: string): Part[] {
  return [{ text, path: false }]
}

function addressParts(key: string, from: string, to: string): Part[] {
  const marked = t(key, { from: `${PATH_MARK}${from}${PATH_MARK}`, to: `${PATH_MARK}${to}${PATH_MARK}` })
  return marked.split(PATH_MARK).map((text, index) => ({ text, path: index % 2 === 1 }))
}

function describe(consequence: RestoreConsequence): Part[] {
  switch (consequence.kind) {
    case 'status': {
      const { change, allLocales } = consequence
      if (change === 'republish') return plain(t('revisions.consequenceRepublish'))
      if (change === 'live') return plain(t(allLocales ? 'revisions.consequenceLiveAll' : 'revisions.consequenceLive'))
      const offline = t(allLocales ? 'revisions.consequenceOfflineAll' : 'revisions.consequenceOffline')
      return plain(consequence.files ? `${offline} ${t('revisions.consequenceFiles')}` : offline)
    }
    case 'shared':
      return plain(t('revisions.consequenceShared', { fields: fieldNames(consequence.fields, props.fieldLabels).join(', ') }))
    case 'address':
      return addressParts(consequence.allLocales ? 'revisions.consequenceAddressAll' : 'revisions.consequenceAddress', consequence.from, consequence.to)
    case 'parent':
      return plain(consequence.allLocales ? `${t('revisions.consequenceParent')} ${t('revisions.consequenceAllLocales')}` : t('revisions.consequenceParent'))
  }
}

const lines = computed(() => {
  const list = props.consequences.map((consequence) => ({ key: consequence.kind, parts: describe(consequence) }))
  const redirect = props.consequences.some((consequence) => (consequence.kind === 'address' || consequence.kind === 'parent') && consequence.redirect)
  return redirect ? [...list, { key: 'redirect', parts: plain(t('revisions.consequenceRedirect')) }] : list
})
</script>

<template>
  <KestrelUiAlert v-if="lines.length" variant="warning">
    <template #title>{{ t('revisions.consequencesTitle') }}</template>
    <ul class="page-history-consequences">
      <li v-for="line in lines" :key="line.key"><template v-for="(part, index) in line.parts" :key="index"><span v-if="part.path" class="page-history-consequences__path">{{ part.text }}</span><template v-else>{{ part.text }}</template></template></li>
    </ul>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.page-history-consequences {
  margin: 0;
  padding-inline-start: var(--space-4);
}
.page-history-consequences__path {
  white-space: nowrap;
}
</style>
