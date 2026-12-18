import type { EditFormPort } from '../types'

type ConflictMembers = Pick<EditFormPort, 'expectedUpdatedAt' | 'readStored' | 'rebasePlan' | 'rebaseOnto' | 'showConflict'>

/** The members of `EditFormPort` that follow a stale write, for a fake form whose writes never meet one: no version token, nothing stored to read. */
export function noConflict(expectedUpdatedAt: number | null = null): ConflictMembers {
  return {
    expectedUpdatedAt: () => expectedUpdatedAt,
    readStored: () => Promise.resolve(null),
    rebasePlan: () => ({ kind: 'merge', keep: {} }),
    rebaseOnto: () => {},
    showConflict: () => {},
  }
}
