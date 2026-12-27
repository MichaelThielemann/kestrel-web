import type { InjectionKey, Ref } from 'vue'
import { humanizeName } from '#kestrel-core/app/utils/humanize-name'
import type { PreviewBlockNames } from '#kestrel-core/app/utils/preview-channel'
import { isSourceError } from '#kestrel-core/app/utils/source-error'

/** Why a block failed to render: a data source that did not answer (`source`) or an error of the block itself. */
export type BlockFailureCause = 'block' | 'source'

/** What a preview shows about a failed block; `message` is the error's own text, which only a development build carries. */
export interface BlockFailure {
  cause: BlockFailureCause
  message?: string
}

/** The text in front of the cause where a block failed to render, with the language it is written in. */
export interface BlockErrorMark {
  label: string
  lang?: string
  /** The text of each cause; without it the label stands alone. */
  causes?: Readonly<Record<BlockFailureCause, { text: string; lang?: string }>>
  /** The names of the blocks, shown above the text. */
  names?: PreviewBlockNames
}

/** Marks a block that failed to render, with its cause, wherever the page is a preview; without it only an editable renderer does. */
export const BLOCK_ERROR_MARK: InjectionKey<Readonly<Ref<BlockErrorMark>>> = Symbol('kestrel:block-error-mark')

/** Sorts what a block threw into its cause and keeps the message for a development build (`dev`) only, since it can hold internal addresses. */
export function blockFailure(error: unknown, dev: boolean): BlockFailure {
  const cause = isSourceError(error) ? 'source' : 'block'
  return dev ? { cause, message: error instanceof Error ? error.message : String(error) } : { cause }
}

/** The name a preview gives a block: the one of the block `id` where the editor sent it, else the label of its type, or a readable form of the type when no block of the site has it. */
export function markedBlockName(names: PreviewBlockNames | undefined, type: string, id?: string): string | undefined {
  if (names === undefined) return undefined
  const own = id !== undefined && names.byId !== undefined && Object.hasOwn(names.byId, id) ? names.byId[id] : undefined
  if (own !== undefined) return own
  return Object.hasOwn(names.byType, type) ? names.byType[type] : humanizeName(type)
}
