import { readonly, shallowRef } from 'vue'

const held = shallowRef<string | null>(null)
let leaving = false
const flushes = new Set<() => Promise<unknown>>()

/** The account whose data this page holds, `null` while it holds none; an expired session keeps it. */
export const heldAccount = readonly(held)

/** Records the account whose data the page holds. Nothing is recorded on the server, which many people share. */
export function holdAccount(id: string | null): void {
  if (!import.meta.client) return
  held.value = id
  if (id !== null) leaving = false
}

export function isOtherAccount(id: string): boolean {
  return held.value !== null && held.value !== id
}

/** Whether the page is being loaded again for another account. It then writes nothing and asks nothing on the way out. */
export function isLeavingForAccount(): boolean {
  return leaving
}

/** Registers work that keeps unsaved input under the account that typed it before the page is left for another one. */
export function beforeAccountLeave(flush: () => Promise<unknown>): () => void {
  flushes.add(flush)
  return () => { flushes.delete(flush) }
}

export async function startAccountLeave(): Promise<void> {
  leaving = true
  await Promise.allSettled([...flushes].map((flush) => flush()))
}
