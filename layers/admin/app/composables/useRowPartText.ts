import { computed } from 'vue'
import type { ComputedRef } from 'vue'
import type { RowPart } from '../utils/row-title'
import { useMediaNames } from './useMediaNames'
import { useRecordOptions } from './useRecordOptions'

/** The words for a row's `part`: a file by its name, a link by its target; `''` while a name is not known. */
export function useRowPartText(part: () => RowPart | null, locale: () => string): ComputedRef<string> {
  const media = () => {
    const value = part()
    return value?.kind === 'media' ? value.ids : []
  }
  const internal = () => {
    const value = part()
    return value?.kind === 'link' && value.link.type === 'internal' ? value.link : null
  }
  const { names } = useMediaNames(media)
  const { selected } = useRecordOptions(
    computed(() => internal()?.collection ?? ''),
    computed(() => {
      const id = internal()?.id
      return id === undefined ? [] : [id]
    }),
    computed(locale),
  )

  return computed(() => {
    const value = part()
    if (value === null) return ''
    if (value.kind === 'text') return value.text
    if (value.kind === 'media') return value.ids.flatMap((id) => names.value.get(id) ?? []).join(', ')
    const { link } = value
    if (link.type === 'external') return link.url
    if (link.type === 'email') return link.email
    if (link.type === 'tel') return link.tel
    const target = selected.value[0]
    return target && !target.placeholder ? target.label : ''
  })
}
