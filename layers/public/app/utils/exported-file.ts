const REVALIDATE_AFTER_MS = 5 * 60_000
const STALL_LIMIT_MS = 30_000

/** A JSON file of the export as the browser holds it for the tab. */
export interface ExportedFile<T> {
  /** What the file held; `null` when the site serves none this version reads, `undefined` before it was read. */
  data: T | null | undefined
  checkedAt: number
  pending?: PendingFile
}

/** A request for a file, shared by its users. */
export interface PendingFile {
  promise: Promise<void>
  controller: AbortController
  users: Set<symbol>
}

/** Turns the text of a fetched file into what is held of it, or `null` when it is not a file this version reads. `signal` is aborted when nobody waits for it any more. */
export type ExportedFileReader<T> = (
  text: string,
  known: T | null | undefined,
  signal: AbortSignal,
) => T | null | Promise<T | null>

/** The held files of `files` at `url`, an empty one when it was not asked for yet. */
export function exportedFileAt<T>(files: Map<string, ExportedFile<T>>, url: string): ExportedFile<T> {
  const file = files.get(url) ?? { data: undefined, checkedAt: 0 }
  files.set(url, file)
  return file
}

/** Whether a held file was read or confirmed within the last five minutes. */
export function isFreshFile(file: ExportedFile<unknown>): boolean {
  return file.data !== undefined && Date.now() - file.checkedAt < REVALIDATE_AFTER_MS
}

/** The members of the JSON object in `text`, or `null` for anything else. */
export function jsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? { ...parsed } : null
  } catch {
    return null
  }
}

async function readText(response: Response, progress: () => void): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return response.text()
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    progress()
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    text += decoder.decode(value, { stream: true })
  }
}

async function fetchFile<T>(
  url: string,
  known: T | null | undefined,
  read: ExportedFileReader<T>,
  signal: AbortSignal,
  progress: () => void,
): Promise<T | null> {
  const response = await fetch(url, { signal, cache: 'no-cache' })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`${url} could not be loaded: HTTP ${response.status}`)
  const text = await readText(response, progress)
  return read(text, known, signal)
}

function request<T>(file: ExportedFile<T>, url: string, user: symbol, read: ExportedFileReader<T>): PendingFile {
  if (file.pending) {
    file.pending.users.add(user)
    return file.pending
  }
  const controller = new AbortController()
  let limit: ReturnType<typeof setTimeout> | undefined
  const progress = (): void => {
    clearTimeout(limit)
    limit = setTimeout(
      () => controller.abort(new Error(`${url} could not be loaded: no progress for ${STALL_LIMIT_MS / 1000} seconds`)),
      STALL_LIMIT_MS,
    )
  }
  progress()
  const readOnce: ExportedFileReader<T> = (text, known, signal) => {
    clearTimeout(limit)
    return read(text, known, signal)
  }
  const promise = fetchFile(url, file.data, readOnce, controller.signal, progress)
    .then((data) => {
      controller.signal.throwIfAborted()
      file.data = data
      file.checkedAt = Date.now()
    })
    .finally(() => {
      clearTimeout(limit)
      if (file.pending?.controller === controller) file.pending = undefined
    })
  file.pending = { promise, controller, users: new Set([user]) }
  return file.pending
}

/**
 * Fetches `url` into `file`, whatever it holds. Calls while a request is on its way share it, and it is aborted once
 * the last user is released or when the file makes no progress for 30 seconds. A failure rejects and leaves the file as
 * it is.
 */
export function renewExportedFile<T>(
  file: ExportedFile<T>,
  url: string,
  user: symbol,
  read: ExportedFileReader<T>,
): Promise<void> {
  return request(file, url, user, read).promise
}

/** `renewExportedFile` for a file that may be used as it is held: a failure rejects only while it holds nothing, and passes for a check otherwise. */
export async function loadExportedFile<T>(
  file: ExportedFile<T>,
  url: string,
  user: symbol,
  read: ExportedFileReader<T>,
): Promise<void> {
  const { promise, users } = request(file, url, user, read)
  try {
    await promise
  } catch (error) {
    if (!file.data || users.size === 0) throw error
    file.checkedAt = Date.now()
  }
}

/** Takes `user` off the request of `file`, which is aborted when nobody else waits for it. */
export function releaseExportedFile(file: ExportedFile<unknown>, user: symbol): void {
  const pending = file.pending
  if (!pending?.users.delete(user) || pending.users.size > 0) return
  file.pending = undefined
  pending.controller.abort()
}
