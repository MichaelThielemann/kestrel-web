import { boundaryCast } from '#kestrel/cast'
import { BLOCKS_FIELD } from '../utils/block-fields'
import type { RevisionDetail, RevisionPage, RevisionRestoreResponse, RevisionSummary } from '#kestrel-admin/types/api'
import { defineAction } from '#kestrel-core/app/utils/actions'
import { answeredMessage, failureDisplay, withDetail, withUnworded, outcomeWords } from '../utils/api-failure'
import { messageOf, withFix, type DisplayText, compactText, fixOf, linesOf, partsOf } from '../utils/display-text'
import { apiRequest } from './steps/api'
import { correctedIn } from './steps/corrected'
import { dialogConfirm } from './steps/guard'
import { opsBusy, toastSuccess } from './steps/notify'
import { dataReload } from './steps/route'
import { undeclaredGroups } from '../utils/answered-gaps'
import { gapGroups } from '../utils/gap-places'
import { humanizeFieldName } from '../utils/humanize'
import { incompleteNotice } from '../utils/gap-notice'
import { fieldNames, restoreProblems, type BlockNamer, type ProblemWording } from '../utils/revision-restore'
import { unreadText } from '../utils/unread-text'
import { unwordedEntries } from '../utils/unworded-entries'
import { validationParts } from '../utils/validation-text'
import { withoutNullBranch } from '../utils/schema-problems'
import { checkedField, missingText, positionPlace } from '../utils/refusal-lines'
import { mediaTypeText } from '../utils/media-type-text'
import { humanizeSchemaMessage, schemaMessageProblem } from '../utils/schema-messages'
import { localizedPathProblems } from './path-problems'
import { hiddenVersion, isStaleConflict, withExpectedUpdatedAt } from '../utils/save-conflict'
import { deletionQuestion, type LostContent } from '../utils/questions'
import type { DeletedParts } from '../utils/undeclared-consent'
import type { ApiFailure, BusyPort, ConfirmPort, RefreshPort, Translate, WithDeps } from './types'

export interface RevisionScope extends WithDeps {
  collection: string
  id: string
  locale: string
}

export interface LoadRevisionsInput extends RevisionScope {
  limit: number
  offset: number
  /** Called with what a failed request says to the reader. */
  failed?: (text: DisplayText) => void
}

export interface ReadRevisionInput extends RevisionScope {
  revisionId: string
  /** Called with what a failed request says to the reader. */
  failed?: (text: DisplayText) => void
}

export interface RestorePort extends BusyPort {
  /** Called with `true` when the server refused this version for good (an address another record holds, no stored content), so trying again is pointless; `rules` says the version breaks the rules of the site, which a retry never changes. */
  setRefused: (refused: boolean, rules?: boolean) => void
}

export interface RestoreRevisionInput extends RevisionScope {
  revisionId: string
  confirmed: boolean
  fieldLabels: Record<string, string>
  /** Names a block prop of the version being restored in the admin language. */
  blockName: BlockNamer
  /** The places the `gaps` of a refusal name, in words. */
  gapPlaces?: (gaps: unknown) => string
  /** The place a JSON Pointer into the version names, in words; absent, only the field it starts at has its label. */
  placeName?: (pointer: string) => string
  /** Whether a version of the entry is online now, which a refused restore leaves there; absent, one is. */
  online?: boolean
  ops: RestorePort
  refresh: RefreshPort
  /** Asked before the restore deletes stored content there is no field for any more. */
  confirm: ConfirmPort
  /** What that question can say about `parts`. */
  lost?: (parts: DeletedParts) => Promise<LostContent>
  /** The `updatedAt` of the record as the editor holds it; the restore is refused when the record was stored since. With `null`, which stands for one the account does not see, nothing is sent and it fails as `versionHidden`. */
  expectedUpdatedAt: number | null | undefined
  /** Called when the restore was refused because the record was stored elsewhere since the editor read it. */
  onStale?: RefreshPort
}

export interface LabelRevisionInput extends RevisionScope {
  revisionId: string
  label: string | null
  ops: BusyPort
}

const loadFailure = (t: Translate, err: ApiFailure): DisplayText =>
  failureDisplay(t, answeredMessage(t, err, t('revisions.loadFailed')), err)

export const loadRevisions = defineAction<LoadRevisionsInput, RevisionPage>({
  name: 'loadRevisions',
  steps: [
    apiRequest<LoadRevisionsInput, RevisionPage, RevisionPage>('api.request:revisions', {
      call: (ctx) => ({
        outcome: null,
        route: ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'revisions', { id: ctx.input.id }),
        query: { locale: ctx.input.locale, limit: ctx.input.limit, offset: ctx.input.offset },
      }),
      onSuccess: (ctx, page) => {
        ctx.result = page
      },
      onError: (ctx, err) => {
        ctx.input.failed?.(loadFailure(ctx.input.deps.t, err))
        ctx.fail(err.message)
      },
    }),
  ],
})

export const readRevision = defineAction<ReadRevisionInput, RevisionDetail>({
  name: 'readRevision',
  steps: [
    apiRequest<ReadRevisionInput, RevisionDetail, RevisionDetail>('api.request:revision', {
      call: (ctx) => ({
        outcome: null,
        route: ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'revision', {
          id: ctx.input.id,
          revisionId: ctx.input.revisionId,
        }),
        query: { locale: ctx.input.locale },
      }),
      onSuccess: (ctx, revision) => {
        ctx.result = revision
      },
      onError: (ctx, err) => {
        ctx.input.failed?.(loadFailure(ctx.input.deps.t, err))
        ctx.fail(err.message)
      },
    }),
  ],
})

const withoutFix = (text: DisplayText): DisplayText => {
  const { fix: _, ...said } = partsOf(text)
  return compactText(said)
}

export const restoreRevision = defineAction<RestoreRevisionInput, RevisionRestoreResponse>({
  name: 'restoreRevision',
  exclusive: true,
  steps: [
    dialogConfirm<RestoreRevisionInput, RevisionRestoreResponse>((ctx) => ctx.input.confirmed),
    opsBusy<RestoreRevisionInput, RevisionRestoreResponse>(true),
    apiRequest<RestoreRevisionInput, RevisionRestoreResponse, RevisionRestoreResponse>('api.request:restore', {
      refuse: (ctx) => hiddenVersion(ctx.input.expectedUpdatedAt),
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'restoreRevision', {
          id: ctx.input.id,
          revisionId: ctx.input.revisionId,
        }),
        outcome: outcomeWords(ctx.input.deps.t, 'revisionRestore'),
        query: withExpectedUpdatedAt({ locale: ctx.input.locale }, ctx.input.expectedUpdatedAt),
      }),
      corrects: false,
      agree: async ({ input: { deps, confirm, online, lost } }, parts) => {
        const { shows, ...known } = (await lost?.(parts)) ?? { total: parts.total, before: null, shows: false }
        const fix = shows && known.before === null ? { fix: deps.t('ask.removal.fixRestore') } : {}
        return confirm(
          deletionQuestion(deps.t, deps.lang?.() ?? 'en', {
            write: 'restore',
            online: online !== false,
            unhidden: parts.unhidden,
            ...known,
            ...fix,
          }),
        )
      },
      onSuccess: (ctx, response) => {
        ctx.result = response
      },
      onError: (ctx, err) => {
        const { deps } = ctx.input
        const { t } = deps
        const lead = t('revisions.restoreFailed')
        if (isStaleConflict(err)) {
          const stale = t('revisions.restoreStale')
          ctx.input.ops.setRefused(false)
          ctx.input.ops.setError?.({ message: stale, fix: t('revisions.restoreStale.fix') }, 'warning')
          void ctx.input.onStale?.()
          ctx.fail(stale)
          return
        }
        if (err.details?.reason === 'incomplete') {
          const { gaps } = boundaryCast<{ gaps?: unknown }>(err.details, 'json')
          const places = ctx.input.gapPlaces?.(gaps) ?? ''
          const paths = gapGroups(gaps).flatMap((group) => group.paths)
          const notice = {
            ...incompleteNotice(t, { online: ctx.input.online !== false }, places, { paths }),
            fix: t('gaps.fix.version'),
          }
          ctx.input.ops.setRefused(true)
          ctx.input.ops.setError?.(notice, 'warning')
          ctx.fail(notice.message)
          return
        }
        const conflict = err.code === 'CONFLICT'
        let refused: boolean
        let message: DisplayText
        let fix: string | undefined
        if (conflict && typeof err.details?.bytes === 'number') {
          refused = true
          message = t('revisions.skippedCannotRestore')
        } else {
          const paths = localizedPathProblems(deps, err.details)
          fix = paths.fix
          const checked = checkedField(err.step)
          const unread = unreadText(t, err.details)
          let unsaid = false
          const wording: ProblemWording = {
            message: (text) => {
              if (schemaMessageProblem(text) === null) unsaid = true
              return validationParts(t, humanizeSchemaMessage(t, deps.lang?.(), text)).cause
            },
            missing: (target) => missingText(t, target),
            checked,
            redundant: (text) => schemaMessageProblem(text)?.key === 'validation.unexpected',
            blockName: ctx.input.blockName,
            block: (block, field, text) => t('revisions.restoreProblemBlock', { block, field, text }),
            position: (segments, field) =>
              ctx.input.placeName?.(`/${[field ?? [], segments].flat().join('/')}`) ??
              positionPlace(
                t,
                deps.lang?.(),
                { field, label: ctx.input.fieldLabels[field ?? ''], block: field === BLOCKS_FIELD },
                segments,
              ),
            mediaType: (accept, contentType) => mediaTypeText(t, accept, contentType, 'revisions.restoreMediaType'),
            ...(unread === undefined ? {} : { unread }),
          }
          const others = restoreProblems({ ...err.details, fields: paths.rest }, ctx.input.fieldLabels, wording)
          const lines = [...paths.texts, ...others]
          const brokenRules =
            (err.code === 'VALIDATION' || err.code === 'DANGLING_REF' || err.code === 'MEDIA_TYPE_NOT_ACCEPTED') &&
            lines.length > 0
          refused = (conflict || brokenRules) && lines.length > 0
          const named =
            paths.texts.length > 0 ||
            unread !== undefined ||
            (err.details?.refs?.length ?? 0) > 0 ||
            [...paths.rest, ...withoutNullBranch(err.details?.problems ?? [])].some(
              (entry) => schemaMessageProblem(entry.message) !== null,
            )
          if (lines.length > 0)
            message = {
              message: brokenRules && paths.texts.length === 0 ? t('revisions.restoreRulesRefused') : lead,
              lines,
            }
          else if (conflict && err.details?.reason === 'claimed-concurrently')
            message = { message: withDetail(t, lead, t('revisions.pathClaimed')), fix: t('revisions.pathClaimed.fix') }
          else message = answeredMessage(t, err, lead)
          if (unsaid) {
            const said = withUnworded(
              t,
              message,
              err.message,
              unwordedEntries(paths.rest, err.details?.problems ?? [], err.message),
            )
            message = named ? withoutFix(said) : { ...partsOf(said), unworded: 'all' }
          }
          if (refused)
            fix ??= fixOf(message) ?? t('revisions.restoreByHand.fix', { button: t('revisions.showDifferences') })
        }
        ctx.input.ops.setRefused(refused, refused && !conflict)
        ctx.input.ops.setError?.(failureDisplay(t, refused ? withFix(message, fix) : message, err))
        ctx.fail([messageOf(message), ...linesOf(message)].join(' '))
      },
    }),
    dataReload<RestoreRevisionInput, RevisionRestoreResponse>(),
    toastSuccess<RestoreRevisionInput, RevisionRestoreResponse>(
      (ctx) => {
        const dropped = ctx.result?.restore?.dropped ?? []
        const kept = ctx.result ? undeclaredGroups(ctx.result) : []
        const places = kept.length === 0 ? '' : (ctx.input.gapPlaces?.(kept) ?? '')
        return {
          ...(dropped.length === 0
            ? { key: 'revisions.restored' }
            : {
                key: 'revisions.restoredWithoutFields',
                params: { fields: fieldNames(dropped, ctx.input.fieldLabels).join(', ') },
              }),
          ...(places === ''
            ? {}
            : {
                listed: {
                  lead: ctx.input.deps.t('trash.undeclared', { places }),
                  lines: [],
                  fix: ctx.input.deps.t('trash.undeclared.fix'),
                },
                tone: 'warning',
              }),
        }
      },
      ({ input: { deps, placeName, fieldLabels }, result }) =>
        correctedIn(deps, [{ answer: result }], ({ path }) => ({
          label:
            placeName?.(path) ?? fieldLabels[path.split('/')[1] ?? ''] ?? humanizeFieldName(path.split('/')[1] ?? path),
        })),
    ),
  ],
  always: [opsBusy<RestoreRevisionInput, RevisionRestoreResponse>(false)],
})

export const labelRevision = defineAction<LabelRevisionInput, RevisionSummary>({
  name: 'labelRevision',
  steps: [
    opsBusy<LabelRevisionInput, RevisionSummary>(true),
    apiRequest<LabelRevisionInput, RevisionSummary, RevisionSummary>('api.request:label', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'labelRevision', {
          id: ctx.input.id,
          revisionId: ctx.input.revisionId,
        }),
        outcome: outcomeWords(ctx.input.deps.t, 'revisionLabel'),
        body: { label: ctx.input.label },
      }),
      corrects: false,
      onSuccess: (ctx, summary) => {
        ctx.result = summary
      },
      onError: (ctx, err) => {
        const { t } = ctx.input.deps
        ctx.input.ops.setError?.(failureDisplay(t, answeredMessage(t, err, t('revisions.labelFailed')), err))
        ctx.fail(err.message || 'revisions.labelFailed')
      },
    }),
    toastSuccess<LabelRevisionInput, RevisionSummary>(
      (ctx) => ({ key: ctx.input.label === null ? 'revisions.labelCleared' : 'revisions.labelSaved' }),
      ({ input: { deps }, result }) =>
        correctedIn(deps, [{ answer: result }], { '/label': { label: deps.t('revisions.labelField') } }),
    ),
  ],
  always: [opsBusy<LabelRevisionInput, RevisionSummary>(false)],
})
