import type { InjectionKey, Ref } from 'vue'
import type { PreviewBlockNames } from '#kestrel-core/app/utils/preview-channel'

/** The text in front of the message where a block failed to render, with the language it is written in. */
export interface BlockErrorMark {
  label: string
  lang?: string
  /** The labels of the block types, shown above the text. */
  names?: PreviewBlockNames
}

/** Marks a block that failed to render, with its error message, wherever the page is a preview; without it only an editable renderer does. */
export const BLOCK_ERROR_MARK: InjectionKey<Readonly<Ref<BlockErrorMark>>> = Symbol('kestrel:block-error-mark')
