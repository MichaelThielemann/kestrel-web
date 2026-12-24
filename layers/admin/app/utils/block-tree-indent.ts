/** Where the rows of one list of the block tree start: in steps of 16 px, and in px where the tree is narrow. */
export interface BlockTreeIndent {
  /** 1 for the blocks of the page itself. */
  level: number
  depth: number
  narrow: number
}

const STEP = 16
const NARROW_LEVEL = 8

export const rootIndent: BlockTreeIndent = { level: 1, depth: 0, narrow: 0 }

/** The blocks in a slot. With several slots a block has a title row for each, which takes a step of its own. */
export function slotIndent(block: BlockTreeIndent, slotCount: number): BlockTreeIndent {
  const steps = slotCount > 1 ? 2 : 1
  const level = block.level + 1
  return { level, depth: block.depth + steps, narrow: block.narrow + (level > 2 ? NARROW_LEVEL : steps * STEP) }
}

/** The title row of a slot, one step before the blocks in it. */
export function titleIndent(blocks: BlockTreeIndent): BlockTreeIndent {
  return { ...blocks, depth: blocks.depth - 1, narrow: blocks.narrow - STEP }
}

/** The custom properties the styles of the block tree take the indentation from. */
export function indentStyle(indent: BlockTreeIndent): Record<string, string | number> {
  return { '--block-tree-depth': indent.depth, '--block-tree-narrow': `${indent.narrow}px` }
}
