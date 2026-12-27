import type { OwnSession } from '#kestrel-admin/types/api'

/** What the confirmation of the sessions dialog is about: one session, or every session but the current one. */
export type SessionConfirm = { kind: 'one'; session: OwnSession } | { kind: 'others' }
