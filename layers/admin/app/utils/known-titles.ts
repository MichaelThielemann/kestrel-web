import type { MediaItem } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { titleText } from '#kestrel-core/app/utils/title-text'
import { listedRecord } from './record-lists'

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const WAIT_MS = 2000

function idsIn(value: unknown): string[] {
  if (typeof value === 'string') return ID.test(value) ? [value] : []
  if (typeof value !== 'object' || value === null) return []
  return Object.values(value).flatMap(idsIn)
}

/** Names the records and files the values refer to: files through `lookUp`, records from the lists the page has loaded. */
export async function knownTitles(
  values: Record<string, unknown>,
  fields: Record<string, SerializedField>,
  lookUp: ((ids: string[]) => Promise<MediaItem[]>) | undefined,
): Promise<(id: string) => string | undefined> {
  const ids = [...new Set(idsIn(values))]
  let giveUp: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<MediaItem[]>((resolve) => {
    giveUp = setTimeout(() => resolve([]), WAIT_MS)
  })
  const files =
    lookUp === undefined || ids.length === 0 ? [] : await Promise.race([lookUp(ids).catch(() => []), timeout])
  clearTimeout(giveUp)
  const names = new Map(files.map((item) => [item.id, item.filename]))
  const labelFields = [
    ...new Set([...Object.values(fields).flatMap((field) => field.relation?.labelField ?? []), 'title', 'name']),
  ]
  return (id) => {
    const record = listedRecord(id)
    const label =
      record === undefined
        ? ''
        : (labelFields.map((key) => titleText(record[key])).find((text) => text.trim() !== '') ?? '')
    return names.get(id) ?? (label || undefined)
  }
}
