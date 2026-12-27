import type { Ref } from 'vue'
import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { runAction } from '#kestrel-core/app/utils/actions'
import type { TrashMissing, TrashRestoreOutcome } from '../actions/collectionTrash'
import { restoreItems, type BulkReport } from '../actions/mediaTrash'
import { toastUnexpected } from '../actions/steps/notify'
import { countMessage } from '../utils/count-message'
import type { DisplayText } from '../utils/display-text'
import { targetKey, trashedTargets, type ReferenceTarget } from '../utils/trashed-targets'
import { trashName, type TrashListRow } from '../utils/collection-trash'
import { humanizeFieldName } from '../utils/humanize'
import { readPages } from '../utils/list-reader'
import { resolveLocalized } from '../utils/localized'
import { restoreMessages } from '../utils/media-removal'
import { readReferrers, type ReferrersRead } from '../utils/references'
import { languageName } from '../utils/stale-messages'
import { leftInTrash, type TrashLeft } from '../utils/trash-more'
import { findCollection } from '../utils/collections'
import { routeFrom } from '../utils/capabilities'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

const SCANNED = 1000
const LINES = 10

/** What a restore left in the trash, named for the dialog that offers it: `restorable` are the rows this account may bring back. */
export interface TrashMore {
  translations: TrashListRow[]
  files: TrashListRow[]
  /** What the entries refer to and a restore from here does not bring back: `gone` for good, or `waiting` in the trash of its own collection. */
  notes: { key: 'gone' | 'waiting', text: DisplayText }[]
  restorable: { translations: string[], files: string[] }
}

/** Reads and restores what the rows of a collection's trash do not show by themselves: rows on other pages, what uses the deleted entries, and what else belongs to a restored one. */
export function useTrashFollowUp(collection: Ref<string>, fields: Ref<Record<string, SerializedField> | undefined> | undefined, nameOf: (id: string) => string) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const deps = useActionDeps()
  const toasts = useToast()
  const { t, lang } = useT()
  const { formatDate } = useAdminFormat()

  async function rowsOf(ids: readonly string[], listed: readonly CollectionTrashItem[]): Promise<CollectionTrashItem[]> {
    const wanted = new Set(ids)
    const here = listed.filter((item) => wanted.has(item.id))
    if (here.length === wanted.size) return here
    const read = await readPages<CollectionTrashItem>(api, {
      route: capabilities.verbRoute(collection.value, 'trash'), maxLimit: capabilities.verbMaxLimit(collection.value, 'trash'), query: {}, most: SCANNED,
      enough: (items) => items.filter((item) => wanted.has(item.id)).length === wanted.size,
    })
    return read === null ? here : read.rows.filter((item) => wanted.has(item.id))
  }

  async function usesOf(items: readonly CollectionTrashItem[]): Promise<ReadonlyMap<string, ReferrersRead> | null> {
    const many = findCollection(schema.value, collection.value)?.capabilities?.referrersMany
    if (many === undefined) return null
    try {
      return await readReferrers(api, routeFrom(many), [...new Set(items.filter((item) => item.kind === 'document').map((item) => item.documentId))])
    } catch {
      return null
    }
  }

  const tracksUse = () => findCollection(schema.value, collection.value)?.capabilities?.referrersMany !== undefined

  const labelOf = (field: string) => resolveLocalized(fields?.value?.[field]?.label, lang.value) ?? humanizeFieldName(field)

  function noteOf(key: 'gone' | 'waiting', refs: TrashLeft['gone'], targetOf: (ref: TrashMissing) => string | undefined): TrashMore['notes'] {
    if (refs.length === 0) return []
    const places = new Map<string, Set<string>>()
    for (const ref of refs) {
      const target = targetOf(ref)
      const place = target === undefined ? labelOf(ref.field) : t('trash.more.place', { field: labelOf(ref.field), name: target })
      places.set(ref.of, (places.get(ref.of) ?? new Set()).add(place))
    }
    const lines = [...places].slice(0, LINES).map(([of, names]) => t('trash.more.in', { name: nameOf(of), places: [...names].join(', ') }))
    if (places.size > LINES) lines.push(t('list.publishMore', { n: places.size - LINES }))
    return [{ key, text: { message: countMessage(t, `trash.more.${key}`, refs.length), lines, fix: t(`trash.more.${key}.fix`) } }]
  }

  async function moreOf(outcomes: readonly TrashRestoreOutcome[]): Promise<TrashMore | null> {
    const left = leftInTrash(outcomes)
    if (left === null) return null
    const trashed = await trashedTargets(api, capabilities, [...left.files.map((id) => ({ to: 'media', id })), ...left.gone])
    const waiting = left.gone.filter((ref) => trashed.has(targetKey(ref)))
    const nameIn = (ref: ReferenceTarget) => {
      const item = trashed.get(targetKey(ref))
      if (item === undefined) return undefined
      return 'filename' in item ? item.filename : trashName(item, t('common.untitled'), findCollection(schema.value, ref.to)?.fields)
    }
    const restorable = {
      translations: capabilities.hasVerb(collection.value, 'restoreTranslationFromTrash') ? left.translations.map(({ id }) => id) : [],
      files: capabilities.has('restoreMedia') ? left.files : [],
    }
    const refused = (allowed: readonly string[]): Partial<TrashListRow> => (allowed.length > 0 ? {} : { message: t('trash.more.noRight'), tone: 'warning' })
    const until = (at: number) => t('trash.more.until', { date: formatDate(at) })
    return {
      translations: left.translations.map(({ id, locale, expiresAt, of }) => ({ id, name: `${nameOf(of)} (${languageName(lang.value, locale)})`, meta: until(expiresAt), ...refused(restorable.translations) })),
      files: left.files.map((id) => {
        const target = { to: 'media', id }
        const item = trashed.get(targetKey(target))
        return { id, name: nameIn(target) ?? t('media.trash.unnamedFile'), ...(item === undefined ? {} : { meta: until(item.expiresAt) }), ...refused(restorable.files) }
      }),
      notes: [...noteOf('gone', left.gone.filter((ref) => !waiting.includes(ref)), () => undefined), ...noteOf('waiting', waiting, nameIn)],
      restorable,
    }
  }

  async function restoreFiles({ files, restorable }: TrashMore): Promise<void> {
    if (restorable.files.length === 0) return
    const reported: { report?: BulkReport } = {}
    const r = await runAction(restoreItems, { deps, ids: restorable.files, report: (report) => { reported.report = report } })
    toastUnexpected(deps, r)
    const report = (r.ok ? r.result : undefined) ?? reported.report
    if (report === undefined) return
    const names = new Map(files.map(({ id, name }) => [id, name]))
    for (const { type, message, timeout } of restoreMessages(t, report, (id) => names.get(id) ?? id)) toasts[type](message, timeout)
  }

  return { rowsOf, usesOf, tracksUse, moreOf, restoreFiles }
}
