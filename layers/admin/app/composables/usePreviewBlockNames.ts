import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useT } from '#kestrel-admin/composables/useT'
import type { PreviewBlockNames } from '#kestrel-core/app/utils/preview-channel'
import { blockDisplayName } from '../utils/block-tree'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'

function namesById(nodes: readonly BlockNode[], defs: Record<string, SerializedBlock>, lang: string): [string, string][] {
  return nodes.flatMap((node) => {
    const alias = 'alias' in node && typeof node.alias === 'string' ? { alias: node.alias } : {}
    const own: [string, string][] = node.id === undefined ? [] : [[node.id, blockDisplayName({ id: node.id, type: node.type, props: node.props ?? {}, ...alias }, defs[node.type], lang)]]
    return [...own, ...Object.values(node.slots ?? {}).flatMap((children) => namesById(children, defs, lang))]
  })
}

/** Names the blocks of a document for its preview, in the admin's language and as the editor's structure does. */
export function usePreviewBlockNames(): (nodes: readonly BlockNode[]) => PreviewBlockNames {
  const { lang } = useT()
  const { blocks } = useBlocks()
  return (nodes) => ({
    lang: lang.value,
    byType: Object.fromEntries(blocks.value.map((def) => [def.name, resolveLocalized(def.label, lang.value) ?? humanizeFieldName(def.name)])),
    byId: Object.fromEntries(namesById(nodes, Object.fromEntries(blocks.value.map((def) => [def.name, def])), lang.value)),
  })
}
