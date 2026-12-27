<script setup lang="ts">
import type { BlockNode } from '#kestrel-admin/types/api'
import { blockDisplayName } from '../utils/block-tree'
import { fieldNames, type RestoreConsequence } from '../utils/revision-restore'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  consequences: readonly RestoreConsequence[]
  fieldLabels: Record<string, string>
}>()

const { t, lang } = useT()
const { blocks: blockDefinitions } = useBlocks()

interface Part {
  text: string
  path: boolean
}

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
      return plain(
        t('revisions.consequenceShared', { fields: fieldNames(consequence.fields, props.fieldLabels).join(', ') }),
      )
    case 'address':
      return addressParts(
        consequence.allLocales ? 'revisions.consequenceAddressAll' : 'revisions.consequenceAddress',
        consequence.from,
        consequence.to,
      )
    case 'parent':
      return plain(
        consequence.allLocales
          ? `${t('revisions.consequenceParent')} ${t('revisions.consequenceAllLocales')}`
          : t('revisions.consequenceParent'),
      )
    case 'shown':
      return plain(
        t(consequence.blocks.length === 1 ? 'revisions.consequenceBlockShown' : 'revisions.consequenceBlocksShown'),
      )
    case 'hidden':
      return plain(
        t(consequence.blocks.length === 1 ? 'revisions.consequenceBlockHidden' : 'revisions.consequenceBlocksHidden'),
      )
  }
}

function blockName(node: BlockNode): string {
  const def = blockDefinitions.value.find((entry) => entry.name === node.type)
  return blockDisplayName({ id: node.id ?? '', type: node.type, props: node.props ?? {} }, def, lang.value, true)
}

const blocksOf = (consequence: RestoreConsequence): string[] =>
  consequence.kind === 'shown' || consequence.kind === 'hidden' ? consequence.blocks.map(blockName) : []

const lines = computed(() => {
  const list = props.consequences.map((consequence) => ({
    key: consequence.kind,
    parts: describe(consequence),
    blocks: blocksOf(consequence),
  }))
  const redirect = props.consequences.some(
    (consequence) => (consequence.kind === 'address' || consequence.kind === 'parent') && consequence.redirect,
  )
  return redirect ? [...list, { key: 'redirect', parts: plain(t('revisions.consequenceRedirect')), blocks: [] }] : list
})
</script>

<template>
  <KestrelUiAlert v-if="lines.length" variant="warning">
    <template #title>{{ t('revisions.consequencesTitle') }}</template>
    <component
      :is="lines.length > 1 ? 'ul' : 'div'"
      class="page-history-consequences"
      :class="{ 'page-history-consequences--single': lines.length === 1 }"
    >
      <component
        :is="lines.length > 1 ? 'li' : 'p'"
        v-for="line in lines"
        :key="line.key"
        class="page-history-consequences__line"
        ><template v-for="(part, index) in line.parts" :key="index"
          ><span v-if="part.path" class="page-history-consequences__path">{{ part.text }}</span
          ><template v-else>{{ part.text }}</template></template
        >
        <ul v-if="line.blocks.length" class="page-history-consequences__blocks">
          <li v-for="(name, index) in line.blocks" :key="index">{{ name }}</li>
        </ul></component
      >
    </component>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.page-history-consequences {
  margin: 0;
  padding-inline-start: var(--k-space-10);
}
.page-history-consequences--single {
  padding: 0;

  .page-history-consequences__line {
    margin: 0;
  }
}
.page-history-consequences__blocks {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
  margin: var(--k-space-4) 0 var(--k-space-6);
  padding: 0 0 0 var(--k-space-8);
  border-inline-start: var(--k-line) solid var(--k-border-strong);
  list-style: none;
  font-weight: var(--k-weight-medium);
  overflow-wrap: anywhere;
}
.page-history-consequences__path {
  white-space: nowrap;
}
</style>
