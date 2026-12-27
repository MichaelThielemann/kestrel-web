import type { Localized, SerializedCollection, SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'

export interface StatusChoice {
  value: string
  label: Localized
}

type WorkflowCollection = Pick<SerializedCollection, 'workflow' | 'fields'>

function isLocalized(value: unknown): value is Localized {
  return typeof value === 'string' || (typeof value === 'object' && value !== null && !Array.isArray(value))
}

function isStatusChoice(value: unknown): value is StatusChoice {
  return (
    typeof value === 'object' &&
    value !== null &&
    'value' in value &&
    'label' in value &&
    typeof value.value === 'string' &&
    isLocalized(value.label)
  )
}

/** The choices of a field that takes one of several values; none for any other field. */
export function choicesOf(field: SerializedField | undefined): StatusChoice[] {
  const raw = field?.options?.choices
  return Array.isArray(raw) ? raw.filter(isStatusChoice) : []
}

/** Looks up an admin text by its key, such as `t` of `useT()`. */
export type AdminWord = (key: string) => string

/** The key of the admin text that names the workflow state a status value stands for, as the editor's status chip shows it; `undefined` for any other value. */
export function workflowWordKey(workflow: Workflow, value: string): string | undefined {
  if (value === workflow.live) return 'editorStatus.word.published'
  if (value === workflow.draft) return 'editorStatus.word.draft'
  if (value === workflow.done) return 'editorStatus.word.finished'
  return undefined
}

function namedChoice<T extends { value: string; label: unknown }>(choice: T, workflow: Workflow, word: AdminWord): T {
  const key = choice.label === choice.value ? workflowWordKey(workflow, choice.value) : undefined
  return key === undefined ? choice : { ...choice, label: word(key) }
}

/** The choices of the workflow status field, empty when the collection has no workflow. With `word`, a choice the project gave no label of its own is named as the editor's status chip names its state. */
export function statusChoices(collection: WorkflowCollection, word?: AdminWord): StatusChoice[] {
  const workflow = collection.workflow
  const field = workflow ? collection.fields[workflow.field] : undefined
  const choices = choicesOf(field)
  return workflow === undefined || word === undefined
    ? choices
    : choices.map((choice) => namedChoice(choice, workflow, word))
}

/** The workflow status field with its choices named as `statusChoices()` names them; any other field as it is. */
export function withStatusWords(
  name: string,
  field: SerializedField,
  workflow: Workflow | undefined,
  word: AdminWord,
): SerializedField {
  const raw: unknown = field.options?.choices
  if (workflow === undefined || name !== workflow.field || !Array.isArray(raw)) return field
  const choices: unknown[] = raw
  return {
    ...field,
    options: {
      ...field.options,
      choices: choices.map((choice): unknown =>
        isStatusChoice(choice) ? namedChoice(choice, workflow, word) : choice,
      ),
    },
  }
}

/** The label of a status value in the admin language; the value in words when no choice carries it. */
export function statusLabel(choices: readonly StatusChoice[], value: string, lang: string): string {
  const choice = choices.find((c) => c.value === value)
  return (choice && resolveLocalized(choice.label, lang)) ?? humanizeFieldName(value)
}

/**
 * The status name to show next to a record that is not live, or `undefined` for a live record and for
 * collections without a workflow. A record without a status counts as a draft.
 */
export function statusHint(
  collection: WorkflowCollection,
  doc: Record<string, unknown>,
  lang: string,
  word?: AdminWord,
): string | undefined {
  const workflow = collection.workflow
  if (!workflow) return undefined
  const raw = doc[workflow.field]
  const value = typeof raw === 'string' && raw !== '' ? raw : workflow.draft
  return value === workflow.live ? undefined : statusLabel(statusChoices(collection, word), value, lang)
}
