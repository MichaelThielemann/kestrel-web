import type { AdminCollection, Localized, SerializedCollection } from '#kestrel-admin/types/kestrel'
import { humanizeFieldName } from './humanize'
import { titleKeyOf } from './record-title'

export interface ListColumn {
  key: 'title' | 'slug' | 'path' | 'status' | 'updatedAt'
  /** The field the column shows and sorts by, where it is not `key`. */
  field?: string
  labelKey: string
  /** The label of that field, which heads the column instead of `labelKey`. */
  label?: Localized
  sortable: boolean
}

export type ListedCollection = SerializedCollection & Pick<AdminCollection, 'versionHidden'>

function nameColumn(schema: SerializedCollection): ListColumn {
  const field = titleKeyOf(schema.fields)
  if (field === undefined ? !Object.hasOwn(schema.fields, 'title') : field === 'slug')
    return {
      key: 'title',
      ...(field === undefined ? {} : { field }),
      labelKey: 'list.col.name',
      sortable: field !== undefined,
    }
  const column: ListColumn = { key: 'title', labelKey: 'list.col.title', sortable: field !== undefined }
  return field === undefined || field === 'title'
    ? column
    : { ...column, field, label: schema.fields[field]?.label ?? humanizeFieldName(field) }
}

/** The columns of a collection's list. The first one names the record by the field its editor shows as the heading, see `titleKeyOf`, and is headed as the name where that is the slug or none. */
export function listColumns(schema: ListedCollection): ListColumn[] {
  const columns: ListColumn[] = [nameColumn(schema)]
  if (schema.routed) columns.push({ key: 'path', labelKey: 'list.col.path', sortable: false })
  else if (schema.hasSlug && columns[0]?.field !== 'slug')
    columns.push({ key: 'slug', labelKey: 'list.col.slug', sortable: true })
  if (schema.status) columns.push({ key: 'status', labelKey: 'list.col.workflow', sortable: true })
  if (!schema.versionHidden) columns.push({ key: 'updatedAt', labelKey: 'list.col.updatedAt', sortable: true })
  return columns
}

export const columnField = (column: ListColumn): string => column.field ?? column.key

export function sortableKeys(schema: ListedCollection): Set<string> {
  return new Set(
    listColumns(schema)
      .filter((c) => c.sortable)
      .map(columnField),
  )
}
