import type { InjectionKey, Ref } from 'vue'

/** How a repeater looked when it left the screen: its rows with their keys and the keys of the open ones. */
export interface RowMemory {
  rows: Record<string, unknown>[]
  keys: number[]
  open: number[]
}

/** The memory of the repeaters of one form, by the path of the repeater; the editor provides it for as long as it shows a record. */
export const rowMemoryKey = Symbol('kestrel.rowMemory') as InjectionKey<Map<string, RowMemory>>

/** The path of the repeater row around a field. */
export const rowPathKey = Symbol('kestrel.rowPath') as InjectionKey<string>

/** Counts the replacements from outside of the lists around a field, its own repeater's included. */
export const rowsReplacedKey = Symbol('kestrel.rowsReplaced') as InjectionKey<Readonly<Ref<string>>>
