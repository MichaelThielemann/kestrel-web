import type { MediaStripPage } from '#kestrel-admin/types/api'
import { defineAction } from '#kestrel-core/app/utils/actions'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { answeredMessage, failureDisplay, outcomeWords } from '../utils/api-failure'
import { lookUpMedia } from '../utils/media-lookup'
import { defineUiStep } from './define'
import { dialogConfirm } from './steps/guard'
import { opsBusy } from './steps/notify'
import type { BusyPort, WithDeps } from './types'
import { messageOf } from '../utils/display-text'

/** An item the walk could not clean, or whose public copy it could not write, with the message of the store and its reason code. */
export type StripItemFailure = MediaStripPage['failed'][number]

/** What the pages walked so far did. */
export interface StripReport {
  /** Pages answered. */
  pages: number
  scanned: number
  changed: number
  unchanged: number
  failed: StripItemFailure[]
  /** Items whose originals are clean but whose public copy is not written. */
  copyFailed: StripItemFailure[]
  /** Ready originals still waiting for a run after the last answered page; null before the first answer. */
  pending: number | null
  /** The walk reached the end of the library. */
  complete: boolean
  /** The walk stopped between two pages because its signal aborted. */
  cancelled: boolean
  /** The file name of every item named in `failed` or `copyFailed` that could be looked up. */
  names: Record<string, string>
}

export interface StripMediaInput extends WithDeps {
  /** The editor confirmed that the stored originals are rewritten for good. */
  confirmed: boolean
  ops: BusyPort
  signal?: AbortSignal
  /** Heard after every answered page with the totals so far. */
  onProgress?: (report: StripReport) => void
  /** Gets the totals when the walk ends or fails, so a failure on a later page still reports the earlier pages. */
  report?: (report: StripReport) => void
}

export function emptyStripReport(): StripReport {
  return {
    pages: 0,
    scanned: 0,
    changed: 0,
    unchanged: 0,
    failed: [],
    copyFailed: [],
    pending: null,
    complete: false,
    cancelled: false,
    names: {},
  }
}

function fresh<T extends { id: string }>(known: readonly T[], items: readonly T[]): T[] {
  const seen = new Set(known.map((item) => item.id))
  return items.filter((item) => !seen.has(item.id) && seen.add(item.id))
}

function add(report: StripReport, page: MediaStripPage): void {
  report.pages += 1
  report.scanned += page.counts.scanned
  report.changed += page.counts.changed
  report.unchanged += page.counts.unchanged
  report.failed.push(...fresh(report.failed, page.failed))
  report.copyFailed.push(...fresh(report.copyFailed, page.copyFailed ?? []))
  report.pending = page.pending
}

async function nameFailures(deps: StripMediaInput['deps'], report: StripReport): Promise<void> {
  const ids = [...new Set([...report.failed, ...report.copyFailed].map((item) => item.id))]
  if (!ids.length || !deps.capabilities.has('listMedia')) return
  try {
    const found = await lookUpMedia(deps.api, deps.capabilities.route('listMedia'), ids)
    report.names = Object.fromEntries(found.map((item) => [item.id, item.filename]))
  } catch {
    report.names = {}
  }
}

const walk = defineUiStep<StripMediaInput, StripReport>('media.strip', async (ctx) => {
  const { deps, signal, ops, onProgress } = ctx.input
  const report = emptyStripReport()
  ctx.result = report
  let after: string | undefined
  try {
    for (;;) {
      if (signal?.aborted) {
        report.cancelled = true
        return
      }
      const page = await deps.api<MediaStripPage>(deps.capabilities.route('stripStoredMedia'), {
        body: after === undefined ? {} : { after },
      })
      add(report, page)
      onProgress?.(report)
      if (page.next === null || page.next === after) {
        report.complete = true
        return
      }
      after = page.next
    }
  } catch (e) {
    const err = toApiError(e)
    const message = answeredMessage(deps.t, err, deps.t('media.strip.failed'))
    ops.setError?.(failureDisplay(deps.t, message, { ...err, outcome: outcomeWords(deps.t, 'mediaStrip') }))
    ctx.fail(messageOf(message))
  } finally {
    await nameFailures(deps, report)
    ctx.input.report?.(report)
  }
})

/** Removes the metadata from the stored originals, one page of the library per request until the server names no next page; refuses without a confirmation, because the files are rewritten for good. A failure on a page ends the walk and is reported through `ops.setError`; the pages before it stay in the report. */
export const stripStoredMedia = defineAction<StripMediaInput, StripReport>({
  name: 'stripStoredMedia',
  exclusive: true,
  steps: [
    dialogConfirm<StripMediaInput, StripReport>((ctx) => ctx.input.confirmed),
    opsBusy<StripMediaInput, StripReport>(true),
    walk,
  ],
  always: [opsBusy<StripMediaInput, StripReport>(false)],
})
