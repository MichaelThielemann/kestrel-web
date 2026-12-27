import { getCurrentInstance, onUnmounted } from 'vue'
import type { MediaItem } from '../types/api'

/** A change to the media library made outside the view that shows it, such as an undo run from a toast after its view was left. */
export interface MediaChange {
  /** File ids that are back in the library. */
  restored: readonly string[]
}

type MediaChangeListener = (change: MediaChange) => void | Promise<void>
type MediaRemovedListener = (fileIds: readonly string[]) => void | Promise<void>

const listeners = new Set<MediaChangeListener>()
const removedListeners = new Set<MediaRemovedListener>()
type MediaFramedListener = (item: MediaItem) => void | Promise<void>
const framedListeners = new Set<MediaFramedListener>()

function subscribe<L>(set: Set<L>, listener: L): () => void {
  set.add(listener)
  const stop = () => {
    set.delete(listener)
  }
  if (getCurrentInstance()) onUnmounted(stop)
  return stop
}

/** Tells every mounted media view about a change and resolves once each has reloaded. */
export async function notifyMediaChanged(change: MediaChange): Promise<void> {
  await Promise.all(
    [...listeners].map(async (listener) => {
      await listener(change)
    }),
  )
}

/** Calls `listener` on every media change until the calling component unmounts or the returned stop function runs. */
export function onMediaChanged(listener: MediaChangeListener): () => void {
  return subscribe(listeners, listener)
}

type MediaStateListener = (ids: readonly string[]) => void
const stateListeners = new Set<MediaStateListener>()

/** Tells every listener that a trash, restore or purge run was answered for these ids, which outdates whatever was offered for their earlier state. */
export function notifyMediaStateRun(ids: readonly string[]): void {
  if (!ids.length) return
  for (const listener of [...stateListeners]) listener(ids)
}

/** Calls `listener` with the ids of every answered run until the calling component unmounts or the returned stop function runs. */
export function onMediaStateRun(listener: MediaStateListener): () => void {
  return subscribe(stateListeners, listener)
}

interface SentRun {
  ids: ReadonlySet<string>
  settled: Promise<void>
}
const sent = new Set<SentRun>()
const overlapping = (ids: readonly string[]) => [...sent].filter((run) => ids.some((id) => run.ids.has(id)))

/** Records that a trash, restore or purge request for these ids is on its way; call the returned function once it is answered or has failed. */
export function mediaRunSent(ids: readonly string[]): () => void {
  let settle: () => void = () => undefined
  const run: SentRun = {
    ids: new Set(ids),
    settled: new Promise<void>((resolve) => {
      settle = resolve
    }),
  }
  sent.add(run)
  return () => {
    sent.delete(run)
    settle()
  }
}

/** Whether a request for any of these ids is on its way. */
export function mediaRunInFlight(ids: readonly string[]): boolean {
  return overlapping(ids).length > 0
}

/** Resolves once no request for any of these ids is on its way. */
export async function mediaRunsSettled(ids: readonly string[]): Promise<void> {
  for (let busy = overlapping(ids); busy.length; busy = overlapping(ids))
    await Promise.all(busy.map((run) => run.settled))
}

/** Tells every mounted listener that these files left the library, to the trash or for good, and resolves once each has handled it. */
export async function notifyMediaRemoved(fileIds: readonly string[]): Promise<void> {
  if (!fileIds.length) return
  await Promise.all(
    [...removedListeners].map(async (listener) => {
      await listener(fileIds)
    }),
  )
}

/** Calls `listener` with the file ids of every removal until the calling component unmounts or the returned stop function runs. */
export function onMediaRemoved(listener: MediaRemovedListener): () => void {
  return subscribe(removedListeners, listener)
}

/** Tells every mounted listener that an image's focus or crops were saved, with the item as the server answered it. */
export async function notifyMediaFramed(item: MediaItem): Promise<void> {
  await Promise.all(
    [...framedListeners].map(async (listener) => {
      await listener(item)
    }),
  )
}

/** Calls `listener` with every image whose framing was saved, until the calling component unmounts or the returned stop function runs. */
export function onMediaFramed(listener: MediaFramedListener): () => void {
  return subscribe(framedListeners, listener)
}
