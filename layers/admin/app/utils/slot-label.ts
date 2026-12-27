import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'

/** The editor-facing name of a slot: the block's declared label, else the humanized slot name; `null` for an unlabelled `default` slot. */
export function slotLabel(
  block: Pick<SerializedBlock, 'slotLabels'> | undefined,
  slot: string,
  lang: string,
): string | null {
  const declared = resolveLocalized(block?.slotLabels?.[slot], lang)
  if (declared !== undefined) return declared
  return slot === 'default' ? null : humanizeFieldName(slot)
}
