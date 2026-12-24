import { describe, expect, it } from 'vitest'
import { indentStyle, rootIndent, slotIndent, titleIndent } from './block-tree-indent'

describe('slotIndent', () => {
  it('takes a step per level, and two where the slots have titles', () => {
    expect(slotIndent(rootIndent, 1)).toEqual({ level: 2, depth: 1, narrow: 16 })
    expect(slotIndent(rootIndent, 2)).toEqual({ level: 2, depth: 2, narrow: 32 })
  })

  it('takes 8 px per level from the third level on where the tree is narrow', () => {
    const levels = [slotIndent(rootIndent, 2)]
    for (const slots of [2, 1, 2]) levels.push(slotIndent(levels.at(-1)!, slots))
    expect(levels.map(({ depth }) => depth)).toEqual([2, 4, 5, 7])
    expect(levels.map(({ narrow }) => narrow)).toEqual([32, 40, 48, 56])
  })
})

describe('titleIndent', () => {
  it('stands one step before the blocks of the slot, at every level', () => {
    const second = slotIndent(rootIndent, 2)
    const third = slotIndent(second, 2)
    expect(indentStyle(titleIndent(second))).toEqual({ '--block-tree-depth': 1, '--block-tree-narrow': '16px' })
    expect(indentStyle(titleIndent(third))).toEqual({ '--block-tree-depth': 3, '--block-tree-narrow': '24px' })
  })
})
