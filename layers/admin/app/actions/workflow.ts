import { defineAction } from '#kestrel-core/app/utils/actions'
import type { Document } from '#kestrel-admin/types/api'
import type { AdminTransition } from '#kestrel-admin/types/kestrel'
import { routeFrom } from '../utils/capabilities'
import { answeredMessage, isOutcomeUnknown, outcomeWords } from '../utils/api-failure'
import { hiddenVersion, isStaleConflict } from '../utils/save-conflict'
import { apiRequest } from './steps/api'
import { correctedIn } from './steps/corrected'
import { toastFailure, toastSuccess } from './steps/notify'
import type { WithDeps } from './types'
import { withMessage } from '../utils/display-text'

export interface TransitionInput extends WithDeps {
  /** No message about the new state, because another one says it. */
  quiet?: boolean
  collection: string
  id: string
  transition: AdminTransition
  /** The transition's name in the admin language, for the messages. */
  action: string
  locale: string | undefined
  /** The stored version the transition applies to; an entry with another version is refused. With `null`, which stands for one the account does not see, nothing is sent and it fails as `versionHidden`. */
  expectedUpdatedAt: number | null | undefined
  /** The state the entry is in afterwards, in the admin language, for the success message. */
  stateAfter: string
  comment?: string
  /** Called when the server reports the entry as stored under another version. */
  onStale?: () => void
  /** Called when nobody knows whether the server ran the transition. */
  onUnanswered?: () => void
}

export interface ScheduleInput extends WithDeps {
  collection: string
  id: string
  transition: AdminTransition
  action: string
  locale: string | undefined
  /** The time to run the transition, in milliseconds since the epoch. */
  at: number
  /** The time as the person reads it, for the success message. */
  when: string
}

export interface UnscheduleInput extends WithDeps {
  collection: string
  id: string
  transition: AdminTransition
  locale: string | undefined
}

const sentence = (text: string): string => (/[.!?…]$/.test(text) ? text : `${text}.`)

function query(locale: string | undefined, expectedUpdatedAt?: number | null): Record<string, unknown> {
  return {
    ...(locale === undefined ? {} : { locale }),
    ...(expectedUpdatedAt === null || expectedUpdatedAt === undefined ? {} : { expectedUpdatedAt }),
  }
}

export const runTransition = defineAction<TransitionInput, Document>({
  name: 'runTransition',
  steps: [
    apiRequest<TransitionInput, Document, Document>('api.request', {
      refuse: (ctx) => hiddenVersion(ctx.input.expectedUpdatedAt),
      call: (ctx) => {
        const { transition, id, locale, expectedUpdatedAt, comment } = ctx.input
        const capability = transition.run
        if (capability === undefined) return ctx.fail('workflow.noCapability')
        return {
          route: routeFrom(capability, { id }),
          outcome: outcomeWords(ctx.input.deps.t, 'workflowRun', { action: ctx.input.action }),
          query: query(locale, expectedUpdatedAt),
          body: comment === undefined || comment === '' ? {} : { comment },
        }
      },
      corrects: false,
      onSuccess: (ctx, document) => {
        ctx.result = document
      },
      onError: (ctx, err) => {
        const { deps, action } = ctx.input
        if (isOutcomeUnknown(err)) ctx.input.onUnanswered?.()
        if (isStaleConflict(err)) {
          ;(deps.toast.warning ?? deps.toast.error)(deps.t('workflow.stale'))
          ctx.input.onStale?.()
          ctx.fail(err.message)
        }
        toastFailure(
          deps,
          withMessage(answeredMessage(deps.t, err, deps.t('workflow.runFailedLead', { action })), sentence),
          err,
        )
        ctx.fail(err.message)
      },
    }),
    toastSuccess<TransitionInput, Document>(
      (ctx) => (ctx.input.quiet ? null : { key: 'workflow.moved', params: { state: ctx.input.stateAfter } }),
      ({ input: { deps }, result }) =>
        correctedIn(deps, [{ answer: result }], { '/comment': { label: deps.t('workflow.commentLabel') } }),
    ),
  ],
})

export const scheduleTransition = defineAction<ScheduleInput, unknown>({
  name: 'scheduleTransition',
  steps: [
    apiRequest<ScheduleInput, unknown, unknown>('api.request', {
      call: (ctx) => {
        const { transition, id, locale, at } = ctx.input
        const capability = transition.schedule
        if (capability === undefined) return ctx.fail('workflow.noCapability')
        return {
          route: routeFrom(capability, { id }),
          outcome: outcomeWords(ctx.input.deps.t, 'workflowSchedule', { action: ctx.input.action }),
          query: query(locale),
          body: { at },
        }
      },
      onSuccess: () => {},
      onError: (ctx, err) => {
        const { deps, action } = ctx.input
        toastFailure(
          deps,
          withMessage(answeredMessage(deps.t, err, deps.t('workflow.scheduleFailedLead', { action })), sentence),
          err,
        )
        ctx.fail(err.message)
      },
    }),
    toastSuccess<ScheduleInput, unknown>((ctx) => ({
      key: 'workflow.scheduleSaved',
      params: { action: ctx.input.action, when: ctx.input.when },
    })),
  ],
})

export const unscheduleTransition = defineAction<UnscheduleInput, unknown>({
  name: 'unscheduleTransition',
  steps: [
    apiRequest<UnscheduleInput, unknown, unknown>('api.request', {
      call: (ctx) => {
        const { transition, id, locale } = ctx.input
        const capability = transition.unschedule
        if (capability === undefined) return ctx.fail('workflow.noCapability')
        return {
          route: routeFrom(capability, { id }),
          outcome: outcomeWords(ctx.input.deps.t, 'workflowUnschedule'),
          query: query(locale),
        }
      },
      onSuccess: () => {},
      onError: (ctx, err) => {
        const { deps } = ctx.input
        toastFailure(
          deps,
          withMessage(answeredMessage(deps.t, err, deps.t('workflow.unscheduleFailedLead')), sentence),
          err,
        )
        ctx.fail(err.message)
      },
    }),
    toastSuccess<UnscheduleInput, unknown>(() => ({ key: 'workflow.unscheduled' })),
  ],
})
