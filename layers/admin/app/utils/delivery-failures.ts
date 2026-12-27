import type { StaleStatus, TypeStatus } from '#kestrel-admin/types/api'
import { leftAddress, type KeptAddress } from './kept-address'
import { reasonText, wordedFailure } from './reason-text'
import {
  failureTarget,
  renderFailureView,
  repairStep,
  staysFailed,
  visitorsNote,
  type FailedBlockName,
  type FailureOptions,
  type RenderFailureView,
} from './render-failure'
import { counted, entryLink, type WithheldRow } from './withheld-messages'

type Translate = (key: string, params?: Record<string, unknown>) => string

/** One failed render or deletion of a content type. */
export type FailedOutput = TypeStatus['failures']['outputs'][number] & KeptAddress

/** What the delivery status says about outputs that failed or are left over: a sentence, what stands behind it, the affected pages and how many more there are. */
export interface DeliveryNote {
  key: string
  tone: 'failed' | 'info'
  text: string
  cause?: string | null
  /** What visitors see of every page meanwhile; each row says it where the pages differ. */
  visitors?: string
  fix?: string
  /** The server's own English text about the cause, for who may manage the system. */
  server?: string
  /** The parts a refused render left out, each with its cause and fix; it stands in place of `cause`, `fix` and `server`. */
  failure?: RenderFailureView
  rows: WithheldRow[]
  more: number
  /** Says pages whose render failed and may succeed when tried again, so rendering them again belongs after it. */
  renders?: true
}

/** What a note about failed outputs depends on: who reads it, which entries they open and what a type is called. */
export interface DeliveryReader {
  manages: boolean
  canOpen: (type: string) => boolean
  /** May change an entry of the type. */
  canWrite: (type: string) => boolean
  /** Changes a live entry of the type through a working copy, which is published apart from saving. */
  savesCopy: (type: string) => boolean
  typeLabel: (type: string) => string
  /** May render an entry of the type again. */
  canRender?: (type: string) => boolean
  /** Names a failed block; by its technical name without. */
  blockName?: FailedBlockName
  /** Names a text of an entry of the type or of a block in it. */
  textName?: (type: string) => FailureOptions['textName']
}

const cannotRecover = ({ what, error, reason }: FailedOutput): boolean =>
  what === 'render' && staysFailed({ error, reason, staleError: null })

function refusedRender(t: Translate, output: FailedOutput, reader: DeliveryReader): RenderFailureView | undefined {
  if (output.what !== 'render') return undefined
  const entry = { error: output.error, staleError: null, stale: true, staleFailed: output.attemptsLeft === 0 }
  const options = {
    retry: reader.canRender?.(output.type) ?? false,
    log: reader.manages,
    step: repairStep({
      canWrite: reader.canWrite(output.type),
      savesCopy: reader.savesCopy(output.type),
      copy: undefined,
    }),
    collectionLabel: reader.typeLabel,
    textName: reader.textName?.(output.type),
  }
  return renderFailureView(t, entry, options, reader.blockName)
}

function listedFailure(
  t: Translate,
  output: FailedOutput,
  reader: DeliveryReader,
): Pick<DeliveryNote, 'cause' | 'fix' | 'server'> {
  const target = failureTarget(output)
  if (reader.manages) {
    const { server, ...worded } = wordedFailure(t, output.error, output.reason, 'delivery.output', target)
    return { ...worded, ...(server === null ? {} : { server }) }
  }
  const worded = output.reason
    ? reasonText(t, { step: 'delivery.output', details: { reason: output.reason }, target })
    : null
  return { cause: worded?.message ?? t('reason.unknownCause'), fix: worded?.fix ?? t('reason.details.editor') }
}

function visitorsNotes(t: Translate, outputs: readonly FailedOutput[]): { all?: string; each: (string | undefined)[] } {
  const each = outputs.map((output) => (output.what === 'render' ? visitorsNote(t, output) : undefined))
  const [first] = each
  if (outputs.length === 1) return first === undefined ? { each } : { each: [], all: first }
  const online = new Set(outputs.map(({ path }) => !!path))
  if (online.size > 1 || outputs.some((output) => output.what !== 'render' || leftAddress(output) !== null))
    return { each }
  return { each: [], all: t(online.has(true) ? 'delivery.keepsPrevious' : 'delivery.notOnline') }
}

function failureGroups(t: Translate, listed: readonly FailedOutput[], reader: DeliveryReader): DeliveryNote[] {
  const groups = new Map<
    string,
    {
      outputs: FailedOutput[]
      failure: RenderFailureView | undefined
      said: Pick<DeliveryNote, 'cause' | 'fix' | 'server'>
    }
  >()
  for (const output of listed) {
    const failure = refusedRender(t, output, reader)
    const said = failure ? {} : listedFailure(t, output, reader)
    const key = JSON.stringify([output.what, failure ?? (output.reason ? { ...said, server: undefined } : said)])
    const group = groups.get(key) ?? { outputs: [], failure, said }
    if (group.outputs.every((other) => other.since <= output.since)) group.said = said
    group.outputs.push(output)
    groups.set(key, group)
  }
  return [...groups].map(([key, { outputs, failure, said }]): DeliveryNote => {
    const visitors = visitorsNotes(t, outputs)
    return {
      key,
      tone: 'failed',
      text: counted(
        t,
        outputs[0]?.what === 'removal' ? 'delivery.removalFailed' : 'delivery.renderFailed',
        outputs.length,
      ),
      ...(outputs.some((output) => output.what === 'render' && !cannotRecover(output)) ? { renders: true } : {}),
      ...(visitors.all === undefined ? {} : { visitors: visitors.all }),
      ...(failure ? { failure } : said),
      rows: outputs.map((output, i): WithheldRow => {
        const row: WithheldRow = {
          key: `${output.type}/${output.docId}/${output.locale}`,
          path: output.failedPath ?? output.path ?? `${reader.typeLabel(output.type)} ${output.docId}`,
          to: entryLink(output, reader.canOpen),
        }
        if (output.attemptsLeft === 0 && !cannotRecover(output)) row.note = t('delivery.noRetry')
        if (visitors.each[i] !== undefined) row.visitors = visitors.each[i]
        return row
      }),
      more: 0,
    }
  })
}

/** `status` with the `listed` renders no retry can repair counted as failed instead of waiting. */
export function settledCounts(status: StaleStatus, listed: readonly FailedOutput[]): StaleStatus {
  const stuck = listed.filter((output) => output.attemptsLeft > 0 && cannotRecover(output)).length
  const moved = Math.min(stuck, status.stale)
  return moved === 0 ? status : { ...status, stale: status.stale - moved, failed: status.failed + moved }
}

/** Whether the notes built from `listed` and the count of unlisted failures already say every page `status` counts as failed. */
export function failuresSaidByNotes(status: StaleStatus, listed: readonly FailedOutput[]): boolean {
  const renders = listed.filter((output) => output.what === 'render').length
  const hidden = Math.max(0, status.failures.total - status.failures.withoutType - listed.length)
  return renders > 0 && renders + hidden >= status.failed
}

/**
 * The notes on failed and left-over outputs: one per cause among the `listed` failures, how many failures the lists do
 * not show, those of types the content model no longer has, and addresses whose files belong to no page.
 */
export function deliveryNotes(
  t: Translate,
  status: StaleStatus | null,
  listed: readonly FailedOutput[],
  reader: DeliveryReader,
): DeliveryNote[] {
  if (!status) return []
  const notes = failureGroups(t, listed, reader)
  const hidden = status.failures.total - status.failures.withoutType - listed.length
  const referral = reader.manages ? {} : { fix: t('reason.details.editor') }
  if (hidden > 0)
    notes.push({
      key: 'hidden',
      tone: 'failed',
      text: counted(t, 'delivery.failuresUnlisted', hidden),
      renders: true,
      ...referral,
      rows: [],
      more: 0,
    })
  if (status.failures.withoutType > 0) {
    notes.push({
      key: 'withoutType',
      tone: 'failed',
      text: counted(t, 'delivery.withoutType', status.failures.withoutType),
      ...(reader.manages ? { cause: t('delivery.withoutTypeLog'), fix: t('delivery.withoutTypeFix') } : referral),
      rows: [],
      more: 0,
    })
  }
  const orphans = status.orphans?.count ?? 0
  if (orphans > 0) {
    notes.push({
      key: 'orphans',
      tone: 'info',
      text: counted(t, 'delivery.orphans', orphans),
      ...(reader.manages ? { cause: t('delivery.orphansLog') } : referral),
      rows: [],
      more: 0,
    })
  }
  return notes
}
