import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useT } from '#kestrel-admin/composables/useT'
import type { PreviewBlockNames } from '#kestrel-core/app/utils/preview-channel'
import { blockDisplayName, blockTypeLabel, type BlockRow } from '../utils/block-tree'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'
import { slotLabel } from '../utils/slot-label'

type Defs = Record<string, SerializedBlock>

function rowOf(node: BlockNode, id: string): BlockRow {
  const alias = 'alias' in node && typeof node.alias === 'string' ? { alias: node.alias } : {}
  return { id, type: node.type, props: node.props ?? {}, ...alias }
}

function namesById(nodes: readonly BlockNode[], defs: Defs, lang: string): [string, string][] {
  return nodes.flatMap((node) => {
    const own: [string, string][] =
      node.id === undefined ? [] : [[node.id, blockDisplayName(rowOf(node, node.id), defs[node.type], lang)]]
    return [...own, ...Object.values(node.slots ?? {}).flatMap((children) => namesById(children, defs, lang))]
  })
}

function markerNames(
  nodes: readonly BlockNode[],
  defs: Defs,
  t: ReturnType<typeof useT>['t'],
  lang: string,
  parent?: { place: string; hidden: boolean },
): [string, string][] {
  return nodes.flatMap((node, index) => {
    const def = defs[node.type]
    const row = rowOf(node, node.id ?? '')
    const label = row.alias?.trim() ? blockDisplayName(row, def, lang) : blockTypeLabel(row, def, lang)
    const placed = t('preview.blockName', { name: label, pos: index + 1 })
    const within = (own: string): string =>
      parent ? t('preview.blockNameIn', { name: own, parent: parent.place }) : own
    const name = within(placed)
    const hidden = node.hidden === true
    const state = hidden ? t('blocks.hiddenMarker') : parent?.hidden ? t('blocks.hiddenWithParent') : null
    const own: [string, string][] =
      node.id === undefined ? [] : [[node.id, state === null ? name : `${name}, ${state}`]]
    const children = Object.entries(node.slots ?? {}).flatMap(([slot, list]) => {
      const title = (def?.slots?.length ?? 0) > 1 ? (slotLabel(def, slot, lang) ?? t('blocks.slotDefault')) : null
      return markerNames(list, defs, t, lang, {
        place: title === null ? name : within(`${placed}, ${title}`),
        hidden: hidden || (parent?.hidden ?? false),
      })
    })
    return [...own, ...children]
  })
}

/** Names the blocks of a document for its preview, in the admin's language and as the editor's structure does. */
export function usePreviewBlockNames(): (nodes: readonly BlockNode[]) => PreviewBlockNames {
  const { t, lang } = useT()
  const { blocks } = useBlocks()
  return (nodes) => {
    const defs: Defs = Object.fromEntries(blocks.value.map((def) => [def.name, def]))
    return {
      lang: lang.value,
      byType: Object.fromEntries(
        blocks.value.map((def) => [def.name, resolveLocalized(def.label, lang.value) ?? humanizeFieldName(def.name)]),
      ),
      byId: Object.fromEntries(namesById(nodes, defs, lang.value)),
      markers: Object.fromEntries(markerNames(nodes, defs, t, lang.value)),
    }
  }
}
