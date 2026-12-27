import type { DisplayText } from './display-text'
import type { IconName } from './icons'
import type { AdminCollection, AdminTransition, Localized } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { gapGroups, gapPlaces, placeName, type GapSchema } from './gap-places'
import { formatSpan } from './insights-format'
import { resolveLocalized } from './localized'
import { isMarkupReason, unknownCause } from './reason-text'
import { unreadText, type UnreadText } from './unread-text'
import { causeAndFix } from './validation-text'
import type { AdminWord } from './workflow-status'
import { workflowWordKey } from './workflow-status'

/** A transition of the collection's workflow as the editor shows it: its text, whether it can run now and why not. */
export interface TransitionView {
  transition: AdminTransition
  label: string
  /** The transition's source states do not include the saved state, or the saved state is unknown. */
  available: boolean
  /** The reason the transition cannot run now, in words; empty when it can. */
  reason: string
}

/** One option of `GET …/workflow`: a transition the document may take now, with what blocks it. */
export interface StatusOption {
  transition: string
  to: string
  blocked: Block | null
}

/** Why the input of an editor could not be saved, in the words and the tone of the notice above its form. */
export interface SaveRefusal {
  text: DisplayText
  tone: 'error' | 'warning'
}

/** What is wrong with `comment` for a step that needs one, or `null`. */
export function commentProblemOf(t: Translate, comment: string): DisplayText | null {
  if (comment === '') return t('workflow.commentMissing')
  return comment.trim() === '' ? { message: t('workflow.commentBlank'), fix: t('workflow.commentBlank.fix') } : null
}

/** What the workflow dialog is asked for. */
export interface WorkflowDialogRequest {
  kind: 'run' | 'schedule'
  /** The step's name in the admin language. */
  action: string
  /** The transition's name where `action` is the admin's own word for it, not a label of the project. */
  verb?: string
  comment: 'none' | 'optional' | 'required'
  /** The unsaved input is saved into the working copy before the step. */
  savesToCopy?: boolean
  /** The entry is publicly reachable before the step and no longer after it. */
  takesOffline?: boolean
  /** The step takes the entry offline and keeps its working copy. */
  keepsCopy?: boolean
  /** Why the input could not be saved; the step then only runs without it. */
  refused?: SaveRefusal
  /** The time the step is already planned for, which a new plan replaces. */
  existingAt?: number
}

export interface Block {
  code: string
  details?: Record<string, unknown>
}

export interface ScheduleView {
  id: string
  transition: string
  at: number
  by: { id: string | null; name: string | null }
  createdAt: number
  state: 'pending' | 'missed'
  blocked: Block | null
}

export interface WorkflowStatus {
  collection: string
  documentId: string
  locale: string
  state: string
  options: StatusOption[]
  schedules: ScheduleView[]
}

export interface HistoryItem {
  id: string
  transition: string
  from: string
  to: string
  actor: { id: string | null; name: string | null }
  scheduledBy: { id: string | null; name: string | null } | null
  comment: string | null
  at: number
}

const TRANSITION_WORDS: Readonly<Record<string, string>> = {
  publish: 'common.publish',
  unpublish: 'common.unpublish',
  finish: 'workflow.transition.finish',
  reopen: 'workflow.transition.reopen',
  submit: 'workflow.transition.submit',
  approve: 'workflow.transition.approve',
  reject: 'workflow.transition.reject',
}

const STATE_WORDS: Readonly<Record<string, string>> = { review: 'workflow.state.review' }

const BLOCK_CODES: readonly string[] = ['incomplete', 'defaultLocale', 'sameActor', 'unknownActor', 'locked', 'state']

/** The admin text of a transition: the project's own label, else the built-in text of a template's transition, else the name. */
export function transitionLabel(
  collection: Pick<AdminCollection, 'workflowLabels'>,
  name: string,
  t: AdminWord,
  lang: string,
): string {
  const own: Localized | undefined = collection.workflowLabels?.transitions?.[name]
  const text = resolveLocalized(own, lang)
  if (text !== undefined) return text
  const key = TRANSITION_WORDS[name]
  return key === undefined ? name : t(key)
}

/** The admin text of a workflow state: the project's own label, else the status field's choice, else the built-in text. */
export function stateLabel(
  collection: Pick<AdminCollection, 'workflowLabels' | 'workflow'>,
  state: string,
  t: AdminWord,
  lang: string,
): string {
  const own: Localized | undefined = collection.workflowLabels?.states?.[state]
  const text = resolveLocalized(own, lang)
  if (text !== undefined) return text
  const key =
    (collection.workflow === undefined ? undefined : workflowWordKey(collection.workflow, state)) ?? STATE_WORDS[state]
  return key === undefined ? state : t(key)
}

const KEPT_REQUIRED = 'kept-required'

const isKeptGap = (block: Block): boolean => block.code === 'incomplete' && block.details?.reason === KEPT_REQUIRED

const localeName = (details: Record<string, unknown> | undefined): string =>
  typeof details?.locale === 'string' ? details.locale.toUpperCase() : ''

/** The sentence for why a transition is blocked, from the code `workflow@1` reports; an unknown code reads generically. */
export function blockText(block: Block, t: (key: string, params?: Record<string, unknown>) => string): string {
  const locale = localeName(block.details)
  if (isKeptGap(block)) return t('workflow.blocked.kept-required')
  if (block.code === 'incomplete') return t('workflow.blocked.incomplete', { locale })
  if (isMarkupReason(block.code))
    return locale === '' ? t(`workflow.blocked.${block.code}`) : t(`workflow.blocked.${block.code}.locale`, { locale })
  return t(BLOCK_CODES.includes(block.code) ? `workflow.blocked.${block.code}` : 'workflow.blocked.unknown')
}

/** What to do about a blocked transition, where the place of the message does not show it. */
export const blockFix = (block: Block, t: (key: string) => string): string | undefined =>
  isKeptGap(block) ? t('workflow.blocked.kept-required.fix') : undefined

function unreadBlock({ code, details }: Block, t: Translate): UnreadText | undefined {
  const { path, locale } = details ?? {}
  return unreadText(t, {
    reason: code,
    ...(typeof path === 'string' ? { path } : {}),
    ...(typeof locale === 'string' ? { locale } : {}),
  })
}

/** That the planned step would not run on the stored entry as it is today, why, and what to do about it. */
export interface ScheduleReason {
  lead: string
  cause: string
  fix?: string
}

/** The languages of the stored entry `scheduleBlock` names places from for `block`: those with an empty required field, or the one with a text the server does not read. */
export function blockedLocales(block: Block, shown: string): string[] {
  if (block.code === 'incomplete')
    return [...new Set(gapGroups(block.details?.gaps).map((group) => group.locale ?? shown))]
  if (!isMarkupReason(block.code)) return []
  return [typeof block.details?.locale === 'string' ? block.details.locale : shown]
}

/** Why a step to be planned is blocked today, with the places of empty required fields and of a text the server does not read named from the stored entry. */
export function scheduleBlock(
  block: Block,
  documents: Readonly<Record<string, Record<string, unknown>>>,
  schema: GapSchema,
  lang: string,
  t: Translate,
  shown: string,
): ScheduleReason {
  const lead = t('workflow.scheduleBlocked')
  const unread = unreadBlock(block, t)
  if (unread !== undefined && unread.pointer !== '') {
    const document = documents[unread.locale ?? shown] ?? documents[''] ?? null
    const language = unread.locale === undefined || unread.locale === shown ? '' : ` (${unread.locale.toUpperCase()})`
    return {
      lead,
      cause: `${placeName(unread.pointer, document, schema, lang, t)}${language}: ${unread.cause}`,
      fix: t(`workflow.scheduleFix.${block.code}`),
    }
  }
  if (isKeptGap(block))
    return {
      lead: t('workflow.scheduleNotLive'),
      cause: blockText(block, t),
      fix: t('workflow.scheduleFix.kept-required'),
    }
  const groups =
    block.code === 'incomplete'
      ? gapGroups(block.details?.gaps).map((group) => ({
          ...group,
          document: documents[group.locale ?? ''] ?? documents[''] ?? null,
        }))
      : []
  if (groups.length === 0) return { lead, cause: blockText(block, t) }
  return {
    lead: t('workflow.scheduleNotLive'),
    cause: t('workflow.scheduleGaps', { places: gapPlaces(groups, null, schema, lang, t, shown) }),
    fix: t('workflow.scheduleGaps.fix'),
  }
}

/** Why a planned step was not run, and what to do about it where something is likely to help. */
export interface MissedReason {
  cause: string
  fix?: string
}

const MISSED_CODES: readonly string[] = ['defaultLocale', 'sameActor', 'unknownActor', 'state']

function missedCause(block: Block, locale: string | undefined, t: Translate, lang: string): string | undefined {
  const { code, details = {} } = block
  if (isKeptGap(block)) return t('workflow.missedCause.kept-required')
  if (code === 'incomplete')
    return typeof details.total === 'number'
      ? t('workflow.missedCause.incompleteTotal', { total: details.total })
      : t('workflow.missedCause.incomplete')
  if (code === 'late' && typeof details.latenessSeconds === 'number')
    return t('workflow.missedCause.late', { span: formatSpan(details.latenessSeconds, lang) })
  if (isMarkupReason(code)) return blockText(block, t)
  if (code === 'gone')
    return locale === undefined
      ? t('workflow.missedCause.gone')
      : t('workflow.missedCause.goneLocale', { locale: locale.toUpperCase() })
  return MISSED_CODES.includes(code) ? t(`workflow.missedCause.${code}`, { locale: localeName(details) }) : undefined
}

/**
 * The wording of the reason stored with a planned step that was not run, for the entry and the bell alike; `locale` is
 * the language of a translatable entry the step was planned for. A reason without a wording reads as an unknown cause.
 */
export function missedReason(
  block: Block | null,
  locale: string | undefined,
  t: Translate,
  lang: string,
): MissedReason {
  const cause = block === null ? undefined : missedCause(block, locale, t, lang)
  if (block === null || cause === undefined) {
    const { message, fix } = unknownCause(t)
    return { cause: message, ...(fix === undefined ? {} : { fix }) }
  }
  return block.code === 'gone'
    ? { cause }
    : {
        cause,
        fix: t(`workflow.missedFix.${isKeptGap(block) ? KEPT_REQUIRED : block.code}`, {
          locale: localeName(block.details),
        }),
      }
}

/** The transitions the caller may run, in the order of the definition, each with whether the saved state allows it and what blocks it. */
export function transitionViews(
  collection: Pick<AdminCollection, 'transitions' | 'workflowLabels'>,
  state: string | undefined,
  options: readonly StatusOption[] | null,
  t: Translate,
  lang: string,
): TransitionView[] {
  const reasonOf = (block: Block): string => {
    const fix = blockFix(block, t)
    return fix === undefined ? blockText(block, t) : causeAndFix(t, blockText(block, t), fix)
  }
  return (collection.transitions ?? [])
    .filter((transition) => transition.run !== undefined && state !== undefined && transition.from.includes(state))
    .map((transition) => {
      const option = options?.find((candidate) => candidate.transition === transition.name)
      const block = option?.blocked ?? (options !== null && option === undefined ? { code: 'state' } : null)
      return {
        transition,
        label: transitionLabel(collection, transition.name, t, lang),
        available: block === null,
        reason: block === null ? '' : reasonOf(block),
      }
    })
}

/** A step the list's bulk bar offers for a selection: a transition the caller may run, with whether it takes entries live. */
export interface BulkStep {
  transition: AdminTransition
  label: string
  /** The step makes the entries live, so the dialog lists what goes public. */
  toLive: boolean
  offLive?: boolean
  /** The transition's name, when its label is the admin's own word rather than one of the project. */
  verb?: string
}

/** `verb` for a step that keeps the admin's own word, so that a whole sentence can be worded for it. */
export function builtInVerb(collection: Pick<AdminCollection, 'workflowLabels'>, name: string): { verb?: string } {
  return collection.workflowLabels?.transitions?.[name] === undefined && Object.hasOwn(TRANSITION_WORDS, name)
    ? { verb: name }
    : {}
}

/** Every transition of the collection the caller may run, in the order of the definition. */
export function bulkSteps(
  collection: Pick<AdminCollection, 'transitions' | 'workflow' | 'workflowLabels'>,
  t: AdminWord,
  lang: string,
): BulkStep[] {
  const live = collection.workflow?.live
  return (collection.transitions ?? [])
    .filter((transition) => transition.run !== undefined)
    .map((transition) => ({
      transition,
      label: transitionLabel(collection, transition.name, t, lang),
      toLive: transition.to === live && !transition.from.includes(live),
      offLive: transition.to !== live && live !== undefined && transition.from.includes(live),
      ...builtInVerb(collection, transition.name),
    }))
}

export interface TransitionLayout {
  /** The step the header offers as a button: the one that makes the entry live, else the first. */
  main: TransitionView | undefined
  /** The remaining steps, offered in a menu. */
  more: TransitionView[]
  /** The steps that can be planned for later. */
  schedulable: TransitionView[]
}

/** The icon of a step, on its button, in a menu and in its dialog: going live, leaving the live state, reopening, or neither. */
export function stepIcon(step: Pick<BulkStep, 'toLive' | 'offLive'> & { name?: string }): IconName {
  if (step.name === 'reopen') return 'pencil'
  if (step.toLive) return 'upload'
  return step.offLive === true ? 'globe-off' : 'check'
}

/** The `stepIcon` of a transition in a workflow whose public state is `live`. */
export function transitionIcon(transition: AdminTransition, live: string | undefined): IconName {
  return stepIcon({
    name: transition.name,
    toLive: transition.to === live,
    offLive: live !== undefined && transition.from.includes(live),
  })
}

/** How the header lays out the open `views`: one main button, the rest in a menu, and the steps that can be planned. */
export function layoutTransitions(views: readonly TransitionView[], live: string | undefined): TransitionLayout {
  const main = views.find((view) => view.transition.to === live) ?? views[0]
  return {
    main,
    more: views.filter((view) => view !== main),
    schedulable: views.filter((view) => view.transition.schedule !== undefined),
  }
}
