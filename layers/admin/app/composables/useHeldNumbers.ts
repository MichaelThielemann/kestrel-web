import { inject, type InjectionKey } from 'vue'
import type { NumberInputReading } from './useNumberReading'

/** The number texts without a value of a screen whose fields come and go: by tile and field. */
export interface HeldNumbers {
  tile: () => string
  texts: Map<string, string>
}

export const heldNumbersKey: InjectionKey<HeldNumbers> = Symbol('kestrel.heldNumbers')

/** Lets the number fields of a tile keep such a text in the surrounding screen; without one they keep it themselves. */
export function useHeldNumbers() {
  const held = inject(heldNumbersKey, null)
  const tile = held?.tile() ?? ''
  const rejected = (field: string): string | null => held?.texts.get(`${tile}/${field}`) ?? null
  const hold = (field: string, reading: NumberInputReading): void => {
    if (reading.problem === null) held?.texts.delete(`${tile}/${field}`)
    else held?.texts.set(`${tile}/${field}`, reading.text)
  }
  return { rejected, hold }
}
