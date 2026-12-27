import type { InjectionKey } from 'vue'
import type { BlockPlace } from './render-problems'

/** A block of a page: its place and the props it has from the stored document. */
export interface BlockContent {
  place: BlockPlace
  props: Record<string, unknown> | undefined
}

/** The block a component is rendered in, which names it for a text of its own that is left out. */
export const BLOCK_CONTENT: InjectionKey<BlockContent> = Symbol('kestrel.blockContent')

/** What a text on a page can come from: the block it is rendered in, or the document of the page for one outside the blocks. */
export interface TextSource {
  block?: BlockContent | null
  document?: unknown
}

interface HeldText {
  pointer: string
  text: string
}

const escaped = (name: string): string => name.replaceAll('~', '~0').replaceAll('/', '~1')

function textsIn(value: unknown): HeldText[] {
  const texts: HeldText[] = []
  const open = [{ pointer: '', value }]
  for (const { pointer, value: held } of open) {
    if (typeof held === 'string') texts.push({ pointer, text: held })
    else if (typeof held === 'object' && held !== null)
      for (const [name, member] of Object.entries(held))
        open.push({ pointer: `${pointer}/${escaped(name)}`, value: member })
  }
  return texts
}

interface ReadTexts {
  texts: HeldText[]
  refused?: Promise<string | undefined>
}

const READ = new WeakMap<object, ReadTexts>()

function readTexts(held: unknown): ReadTexts {
  if (typeof held !== 'object' || held === null) return { texts: textsIn(held) }
  const known = READ.get(held) ?? { texts: textsIn(held) }
  READ.set(held, known)
  return known
}

async function firstRefused(
  texts: readonly HeldText[],
  isRefused: (html: string) => Promise<boolean>,
): Promise<string | undefined> {
  for (const { pointer, text } of texts) if (text.includes('<') && (await isRefused(text))) return pointer
  return undefined
}

/**
 * The JSON Pointer to the stored text `html` was made from: the one that is the same, else the first text of the block
 * that `isRefused` as well, since a block may change its text before it renders it. The texts of a block are read once, however many of its texts are
 * refused. `undefined` where neither is found.
 */
export async function fieldOfText(
  html: string,
  { block, document }: TextSource,
  isRefused: (html: string) => Promise<boolean>,
): Promise<string | undefined> {
  const read = readTexts(block ? block.props : document)
  const same = read.texts.find(({ text }) => text === html)
  if (same !== undefined || !block) return same?.pointer
  read.refused ??= firstRefused(read.texts, isRefused)
  return read.refused
}
