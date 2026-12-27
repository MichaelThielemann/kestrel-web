import type { Ref } from 'vue'
import { notifyMediaStateRun } from './useMediaChanges'
import { bulkOriginOf, useBulkStart, type StartFailure } from '#kestrel-admin/composables/useBulkStart'
import { useSchema } from '#kestrel-admin/composables/useSchema'

/** A file a job works on: its name for the result, and the `updatedAt` it was listed with, which a move sends. */
export interface JobFile {
  id: string
  filename: string
  updatedAt?: number | null
  /** How many entries may lose the file when it is deleted. */
  breakReferences?: number | undefined
}

/**
 * Moving many files, and deleting them for good, as a job of the server. Each start answers `null` where the browser has
 * to do it: for few files, and where the server does not offer the action as a job. Otherwise it resolves with whether
 * the job was created; `failure` then says why it was not.
 */
export function useMediaJobs(): {
  move: (files: readonly JobFile[], folder: string) => Promise<boolean> | null
  purge: (files: readonly JobFile[]) => Promise<boolean> | null
  /** Whether an action on `count` files runs in the browser although it takes a while. */
  staysInTab: (action: 'move' | 'delete', count: number) => boolean
  failure: Ref<StartFailure | null>
} {
  const { schema } = useSchema()
  const { asJob, start, failure, staysInTab } = useBulkStart()
  const originFor = (files: readonly JobFile[]) => {
    const names = new Map(files.map((file) => [file.id, file.filename]))
    return bulkOriginOf([...names.keys()], (id) => names.get(id))
  }

  function move(files: readonly JobFile[], folder: string): Promise<boolean> | null {
    const job = {
      route: schema.value?.mediaBulk?.move,
      entries: files.map(({ id, updatedAt }) => ({ id, updatedAt })),
      body: { folder },
      origin: originFor(files),
    }
    return asJob(job) ? start(job) : null
  }

  async function startPurge(job: Parameters<typeof start>[0], ids: readonly string[]): Promise<boolean> {
    if (!(await start(job))) return false
    notifyMediaStateRun(ids)
    return true
  }

  function purge(files: readonly JobFile[]): Promise<boolean> | null {
    const ids = files.map(({ id }) => id)
    const job = {
      route: schema.value?.mediaBulk?.delete,
      entries: files,
      selection: {
        kind: 'entries',
        entries: files.map(({ id, breakReferences }) => ({
          id,
          ...(breakReferences === undefined ? {} : { breakReferences }),
        })),
      },
      origin: originFor(files),
    }
    return asJob(job) ? startPurge(job, ids) : null
  }

  return { move, purge, failure, staysInTab: (action, count) => staysInTab(schema.value?.mediaBulk?.[action], count) }
}
