import { readonly, shallowRef } from 'vue'

/** Something on the page that a reload for another account touches. */
export type LeaveItem =
  | { kind: 'kept'; what: string }
  | { kind: 'lost'; what: string; text?: string }
  | { kind: 'upload'; what: string; done?: () => boolean }
  | { kind: 'older-draft'; what: string; text: string; savedAt: number; replace: () => Promise<void> }

export type LeaveReport = () => Promise<LeaveItem[]>

const held = shallowRef<string | null>(null)
const heldUsername = shallowRef('')
const changed = shallowRef(false)
const suspected = shallowRef(false)
let leaving = false
const reports = new Set<LeaveReport>()
const resets = new Set<() => void>()

/** The account whose data this page holds, `null` while it holds none; an expired session keeps it. */
export const heldAccount = readonly(held)

export const heldAccountName = readonly(heldUsername)

/** Records the account whose data the page holds. Nothing is recorded on the server, which many people share. */
export function holdAccount(id: string | null, username = ''): void {
  if (!import.meta.client) return
  held.value = id
  heldUsername.value = id === null ? '' : username
  changed.value = false
  suspected.value = false
  if (id !== null) leaving = false
}

export function isOtherAccount(id: string): boolean {
  return held.value !== null && held.value !== id
}

/** Whether another account has signed in since the page loaded its data; no write leaves the page then. */
export function isAccountChanged(): boolean {
  return changed.value
}

export function markAccountChanged(on: boolean): void {
  changed.value = on
}

/** Whether a session ended since the account was last confirmed, so that the next write asks the server first. */
export function isAccountSuspected(): boolean {
  return suspected.value
}

export function suspectAccount(on = true): void {
  suspected.value = on
}

/** Whether the person has let the page load again for another account. It then asks nothing on the way out. */
export function isLeavingForAccount(): boolean {
  return leaving
}

export function startAccountLeave(): void {
  leaving = true
}

/** Registers what a part of the page would keep or lose on a reload for another account; asking also keeps what can be kept. */
export function beforeAccountLeave(report: LeaveReport): () => void {
  reports.add(report)
  return () => {
    reports.delete(report)
  }
}

export async function collectLeaveItems(): Promise<LeaveItem[]> {
  const answers = await Promise.allSettled([...reports].map((report) => report()))
  return answers.flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : []))
}

const storageKey = (site: string): string => `kestrel-admin-account:${site}`

/** Tells the other tabs of the browser who is signed in; an empty id stands for signed out. */
export function publishAccount(site: string, id: string): void {
  if (!import.meta.client) return
  try {
    localStorage.setItem(storageKey(site), id)
  } catch {
    return
  }
}

/** Who the browser last saw signed in on `site`; undefined when nothing tells. */
export function publishedAccount(site: string): string | undefined {
  if (!import.meta.client) return undefined
  try {
    return localStorage.getItem(storageKey(site)) ?? undefined
  } catch {
    return undefined
  }
}

/** Whether another tab has stored a sign-in of another account, or a sign-out, than the one this page holds. */
export function isOtherAccountStored(site: string): boolean {
  const stored = publishedAccount(site)
  return held.value !== null && stored !== undefined && stored !== held.value
}

/** Registers state of a module that a change of account empties. */
export function onAccountReset(reset: () => void): void {
  resets.add(reset)
}

export function runAccountResets(): void {
  for (const reset of resets) reset()
}
