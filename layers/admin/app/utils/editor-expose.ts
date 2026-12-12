import type { DeliveryEntry } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'

export interface EditorExpose {
  dirty: boolean

  canSave: boolean

  canWrite: boolean

  saving: boolean
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void

  workflow: Workflow | undefined

  status: string

  savedStatus: string

  /** The saved record in the editor's form: what `values` is compared with to tell what is unsaved. */
  savedValues: Record<string, unknown>

  setStatus: (next: string) => Promise<void>

  recordTitle: string

  missingTranslation: boolean

  primaryTitle: string

  primaryLocale: string

  locale: string

  translations: Record<string, boolean>

  deliveryEnabled: boolean

  hasDelivery: boolean

  delivery: DeliveryEntry[] | null

  deliveryLoading: boolean

  /** Whether the queue still owes the page's own delivery (`pending`, or `overdue` once it took longer than expected), so the editor shows it as waiting rather than live. */
  deliveryWait: 'pending' | 'overdue' | null

  slug: string

  /** The editor's values as a read-only view. */
  values: Record<string, unknown>

  fieldKeys: string[]

  blocksField: string

  reload: () => Promise<void>
}
