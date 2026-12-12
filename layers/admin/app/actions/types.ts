import type { ApiErrorDetails, Document, EventRelayStatus, PathPreview, PublishStatusEntry, ReferenceTo } from '#kestrel-admin/types/api'
import type { HttpMethod, Workflow } from '#kestrel-admin/types/kestrel'
import type { BlockErrors } from '../composables/useEditFormValidation'
import type { ApiRoute, CapabilityResolver } from '../utils/capabilities'
import type { BlockRow } from '../utils/block-tree'
import type { RowErrorMap } from '../utils/row-errors'

/** The HTTP method of an `ApiRoute`, re-exported for code that builds routes for the action dependencies. @public */
export type { HttpMethod }

export interface ApiRequestOptions {
  body?: Record<string, unknown> | FormData
  query?: Record<string, unknown>
  /** A request no person asked for, such as a timer's poll: it carries `x-kestrel-background`, so it does not keep an idle session alive. */
  background?: boolean
}

export type ApiClient = <T>(route: ApiRoute, options?: ApiRequestOptions) => Promise<T>

export type Translate = (key: string, params?: Record<string, unknown>) => string

export interface ToastPort {
  success: (message: string) => unknown
  /** `timeout` in milliseconds overrides how long the toast stays. */
  error: (message: string, timeout?: number) => unknown
  info: (message: string, timeout?: number) => unknown
  /** A refusal the editor can resolve; a port without it shows such a refusal as an error. */
  warning?: (message: string, timeout?: number) => unknown
  /** Takes down a toast by what `info` answered; a port without it leaves the toast to its timeout. */
  dismiss?: (id: number) => void
}

export type ConfirmPort = (message: string) => boolean

export type QueryValue = string | number | null | undefined | (string | number | null | undefined)[]

export type Destination =
  | { kind: 'path', to: string }
  | { kind: 'query', query: Record<string, QueryValue> }

export type NavigatePort = (destination: Destination) => Promise<unknown>

export type RefreshPort = () => void | Promise<void>

export interface ActionDeps {
  api: ApiClient
  t: Translate
  toast: ToastPort
  capabilities: CapabilityResolver
  /** The admin language, read when a message is built so that an action started before a language switch writes in the new one. */
  lang?: () => string
}

export interface WithDeps { deps: ActionDeps }

export interface BusyPort {
  setBusy: (on: boolean) => void
  busy: () => boolean
  /** `tone: 'warning'` marks a refusal the editor can resolve by changing the input, such as a taken name. */
  setError?: (message: string | null, tone?: 'warning') => void
  /** Marks the operation as refused because the session expired, see `guardAnySucceeded`. */
  setSessionExpired?: (on: boolean) => void
}

/** What the editor knows about the path of the open document: the preview for its current values and the page above it. */
export interface PathContext {
  /** The path preview for the form's current values, asked for now; `null` when none can be given. */
  settle: () => Promise<PathPreview | null>
  /** The title of the page the form holds as the one above the document, `undefined` while it is unknown. */
  parentLabel: () => string | undefined
}

export interface EditFormPort {
  collection: string
  id: string
  mode: 'multi' | 'single'
  deliveryEnabled: boolean
  hasDelivery: boolean
  workflow: () => Workflow | undefined
  status: () => string
  saving: () => boolean
  blocksField: () => string
  fieldKeys: () => string[]
  dirtyKeys: () => string[]
  bodyFor: (keys: string[]) => Record<string, unknown>
  blocks: () => BlockRow[]
  repeaterField: () => string | null
  formError: () => string
  setField: (name: string, value: unknown) => void
  clearErrors: () => void
  setFieldError: (name: string, message: string) => void
  setRowErrors: (field: string, errors: RowErrorMap) => void
  setBlockErrors: (errors: BlockErrors) => void
  setFormError: (message: string) => void
  /** Shows or hides the editor's notice that the session expired and the user should sign in again in another tab. */
  setSessionExpired: (on: boolean) => void
  /** Whether the editor stayed open with the expired-session notice: false once it was left for the sign-in page. */
  sessionExpired: () => boolean
  setSaving: (on: boolean) => void
  validateAll: () => boolean
  validateBlocks: () => number
  /** How many blocks hold input in a field that cannot be turned into a value; a save is refused while there are any. */
  invalidBlockInputs: () => number
  applySaved: (record: Document) => void
  loadDelivery: () => Promise<void>
  /** The delivery entry of the locale being edited, as last loaded; `null` before the first load or for a page that was never rendered. */
  deliveryEntry: () => PublishStatusEntry | null
  /** Follows a delivery the queue still owes: while `queued`, the editor shows it as waiting and reloads the status until it differs from `before`; `false` ends any earlier follow. */
  trackDelivery: (before: PublishStatusEntry | null, queued: boolean) => void
  /** Hands over the toast that announced a followed delivery, so the result takes it down before it shows its own. */
  noteDeliveryToast: (id: unknown) => void
  revealError: () => void
  /** The path preview of the open document; absent while the editor has none. */
  pathContext?: () => PathContext | undefined
}

export interface ApiFailure {
  status: number
  code: string
  retryable: boolean
  message: string
  runId?: string
  /** The pipeline step that failed, as kestrel names it in the answer. */
  step?: string
  details?: ApiErrorDetails
  /** The `x-request-id` the request was sent with. */
  requestId?: string
  /** False when the request got no answer from kestrel or the host server. */
  reached?: boolean
}

export interface ApiCall {
  route: ApiRoute
  body?: Record<string, unknown> | FormData
  query?: Record<string, unknown>
}

export interface EachItemResult<T> {
  id: string
  ok: boolean
  value?: T
  status?: number
  code?: string
  retryable?: boolean
  message?: string
  runId?: string
  details?: ApiErrorDetails
  /** The `x-request-id` the request was sent with. */
  requestId?: string
  /** False when the request got no answer from kestrel or the host server. */
  reached?: boolean
}

export interface EachReport<T> {
  results: EachItemResult<T>[]
  succeeded: number
  failed: number
  lastMessage: string | null
  firstFailure: EachItemResult<T> | null
  /** The run stopped early because its signal aborted. */
  cancelled?: boolean
}

export interface PrecheckReport {
  byId: Map<string, ReferenceTo[]>
  checked: boolean
  /** @deprecated Nothing reads it. A refused lookup is reported by `checked: false`. */
  forbidden: boolean
  verifiable: boolean
  /** The check stopped because the session expired. */
  sessionExpired?: boolean
}

export interface SaveFailure {
  status: number
  code: string
  retryable: boolean
  message: string
  runId?: string
  step?: string
  details?: ApiErrorDetails
  /** The `x-request-id` the request was sent with. */
  requestId?: string
  /** False when the request got no answer from kestrel or the host server. */
  reached?: boolean
}

export interface SaveOutcome {
  record: Document | null
  events: EventRelayStatus | null
  failure: SaveFailure | null
  failed: boolean
}
