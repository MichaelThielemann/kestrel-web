import type { StaleStatus, TypeStatus } from '#kestrel-admin/types/api'
import { failedBlockName, renderFailureView, type RenderFailureView } from './render-failure'
import { counted, entryLink, type WithheldRow } from './withheld-messages'

type Translate = (key: string, params?: Record<string, unknown>) => string

/** One failed render or deletion of a content type. */
export type FailedOutput = TypeStatus['failures']['outputs'][number]

/** What the delivery status says about outputs that failed or are left over: a sentence, what stands behind it, the affected pages and how many more there are. */
export interface DeliveryNote {
  key: string
  tone: 'failed' | 'info'
  text: string
  cause?: string
  fix?: string
  /** The server's own English text about the cause, for who may manage the system. */
  server?: string
  /** The parts a refused render left out, each with its cause and fix; it stands in place of `cause`, `fix` and `server`. */
  failure?: RenderFailureView
  rows: WithheldRow[]
  more: number
}

/** What a note about failed outputs depends on: who reads it, which entries they open and what a type is called. */
export interface DeliveryReader {
  manages: boolean
  canOpen: (type: string) => boolean
  typeLabel: (type: string) => string
  /** May render an entry of the type again. */
  canRender?: (type: string) => boolean
}

function refusedRender(t: Translate, output: FailedOutput, reader: DeliveryReader): RenderFailureView | undefined {
  if (output.what !== 'render') return undefined
  const entry = { error: output.error, staleError: null, stale: true, staleFailed: output.attemptsLeft === 0 }
  const options = { retry: reader.canRender?.(output.type) ?? false, log: reader.manages, step: reader.canOpen(output.type) ? 'save' as const : 'none' as const }
  return renderFailureView(t, entry, options, failedBlockName(t, '', [], {}))
}

function failureGroups(t: Translate, listed: readonly FailedOutput[], reader: DeliveryReader): DeliveryNote[] {
  const groups = new Map<string, { outputs: FailedOutput[], failure: RenderFailureView | undefined }>()
  for (const output of listed) {
    const failure = refusedRender(t, output, reader)
    const key = JSON.stringify([output.what, failure ?? output.error])
    const group = groups.get(key) ?? { outputs: [], failure }
    group.outputs.push(output)
    groups.set(key, group)
  }
  return [...groups].map(([key, { outputs, failure }]) => ({
    key,
    tone: 'failed',
    text: counted(t, outputs[0]?.what === 'removal' ? 'delivery.removalFailed' : 'delivery.renderFailed', outputs.length),
    ...(failure
      ? { failure }
      : { cause: t(reader.manages ? 'reason.seeServerMessage' : 'reason.details.editor'), ...(reader.manages && outputs[0] ? { server: outputs[0].error } : {}) }),
    rows: outputs.map((output): WithheldRow => {
      const row: WithheldRow = { key: `${output.type}/${output.docId}/${output.locale}`, path: output.path ?? `${reader.typeLabel(output.type)} ${output.docId}`, to: entryLink(output, reader.canOpen) }
      if (output.attemptsLeft === 0) row.note = t('delivery.noRetry')
      return row
    }),
    more: 0,
  }))
}

/**
 * The notes on failed and left-over outputs: one per cause among the `listed` failures, how many failures the lists do
 * not show, those of types the content model no longer has, and addresses whose files belong to no page.
 */
export function deliveryNotes(t: Translate, status: StaleStatus | null, listed: readonly FailedOutput[], reader: DeliveryReader): DeliveryNote[] {
  if (!status) return []
  const notes = failureGroups(t, listed, reader)
  const hidden = status.failures.total - status.failures.withoutType - listed.length
  const pointer = reader.manages ? undefined : t('reason.details.editor')
  const last = notes.at(-1)
  if (hidden > 0 && last) last.more = hidden
  else if (hidden > 0) notes.push({ key: 'hidden', tone: 'failed', text: counted(t, 'delivery.failuresUnlisted', hidden), ...(pointer === undefined ? {} : { cause: pointer }), rows: [], more: 0 })
  if (status.failures.withoutType > 0) {
    notes.push({
      key: 'withoutType',
      tone: 'failed',
      text: counted(t, 'delivery.withoutType', status.failures.withoutType),
      ...(reader.manages ? { cause: t('delivery.withoutTypeLog'), fix: t('delivery.withoutTypeFix') } : { cause: t('reason.details.editor') }),
      rows: [],
      more: 0,
    })
  }
  const orphans = status.orphans?.count ?? 0
  if (orphans > 0) {
    notes.push({ key: 'orphans', tone: 'info', text: counted(t, 'delivery.orphans', orphans), cause: reader.manages ? t('delivery.orphansLog') : t('reason.details.editor'), rows: [], more: 0 })
  }
  return notes
}
