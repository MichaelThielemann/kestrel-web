import { computed, ref, shallowRef, watch } from 'vue'
import { correctLinkAddress, type LinkAddressPart } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import type { Ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { useEchoGuard } from './useEchoGuard'
import type { LinkValue, LinkType } from '#kestrel-admin/types/kestrel'
import { valuesEqual } from '../utils/edit-form'

const present = (typed: string, part: LinkAddressPart): string =>
  correctLinkAddress(typed, part).value === '' ? '' : typed

/** What a link field holds on screen. */
export interface LinkDraft {
  typed: string
  stored: LinkValue | null | undefined
  seeded: string
}

export function useLinkField(model: Ref<LinkValue | null | undefined>, allowed: Ref<LinkType[]>) {
  const initial = model.value

  const currentType = ref<LinkType>(initial?.type ?? allowed.value[0] ?? 'external')
  const label = ref(initial?.label ?? '')
  const url = ref(initial?.type === 'external' ? (initial.url ?? '') : '')
  const email = ref(initial?.type === 'email' ? (initial.email ?? '') : '')
  const tel = ref(initial?.type === 'tel' ? (initial.tel ?? '') : '')
  const collection = ref<string | null>(initial?.type === 'internal' ? initial.collection : null)
  const recordId = ref<string | null>(initial?.type === 'internal' ? initial.id : null)
  const hash = ref(initial?.type === 'internal' ? (initial.hash ?? '') : '')

  function build(): LinkValue | null {
    const text = label.value === '' ? (stored.value?.label === null ? null : undefined) : label.value
    const kept = text === undefined ? {} : { label: text }
    const type = currentType.value
    if (type === 'external') {
      const u = present(url.value, 'url')
      return u ? { type: 'external', url: u, ...kept } : null
    }
    if (type === 'email') {
      const e = present(email.value, 'email')
      return e ? { type: 'email', email: e, ...kept } : null
    }
    if (type === 'tel') {
      const t = present(tel.value, 'tel')
      return t ? { type: 'tel', tel: t, ...kept } : null
    }
    if (collection.value && recordId.value) {
      const h = present(hash.value, 'hash')
      return { type: 'internal', collection: collection.value, id: recordId.value, ...(h ? { hash: h } : {}), ...kept }
    }
    return null
  }

  const typed = (): string =>
    JSON.stringify([
      currentType.value,
      label.value,
      url.value,
      email.value,
      tel.value,
      collection.value,
      recordId.value,
      hash.value,
    ])
  const stored = shallowRef(initial)
  const seeded = ref(typed())

  const unaddressed = computed<'text' | 'anchor' | 'dropped' | null>(() => {
    if (typed() === seeded.value) return null
    if (build() !== null)
      return currentType.value !== 'internal' && present(hash.value, 'hash') !== '' ? 'dropped' : null
    if (label.value !== '') return 'text'
    return present(hash.value, 'hash') !== '' ? 'anchor' : null
  })

  let followed: string | null = null

  function reseed(m: LinkValue | null | undefined) {
    const v = m ?? null
    if (v) currentType.value = v.type
    label.value = v?.label ?? ''
    url.value = v?.type === 'external' ? (v.url ?? '') : ''
    email.value = v?.type === 'email' ? (v.email ?? '') : ''
    tel.value = v?.type === 'tel' ? (v.tel ?? '') : ''
    collection.value = v?.type === 'internal' ? v.collection : null
    recordId.value = v?.type === 'internal' ? v.id : null
    hash.value = v?.type === 'internal' ? (v.hash ?? '') : ''
    stored.value = m
    seeded.value = typed()
    followed = seeded.value
  }

  watch([currentType, label, url, email, tel, collection, recordId, hash], () => {
    const takenFromModel = typed() === followed
    followed = null
    if (takenFromModel) return
    const next = typed() === seeded.value ? (stored.value ?? null) : build()
    if (!valuesEqual(next, model.value ?? null)) model.value = next
  })

  useEchoGuard(model, () => (typed() === seeded.value ? (stored.value ?? null) : build()), reseed)

  const snapshot = (): LinkDraft => ({ typed: typed(), stored: stored.value, seeded: seeded.value })
  function restore(draft: LinkDraft): void {
    const [type, text, address, mail, phone, target, id, anchor] = boundaryCast<
      [LinkType, string, string, string, string, string | null, string | null, string]
    >(JSON.parse(draft.typed), 'json')
    currentType.value = type
    label.value = text
    url.value = address
    email.value = mail
    tel.value = phone
    collection.value = target
    recordId.value = id
    hash.value = anchor
    stored.value = draft.stored
    seeded.value = draft.seeded
  }

  const typeModel = computed<LinkType>({
    get: () => currentType.value,
    set: (v) => {
      if (v) currentType.value = v
    },
  })

  return {
    currentType,
    label,
    url,
    email,
    tel,
    collection,
    recordId,
    hash,
    typeModel,
    unaddressed,
    snapshot,
    restore,
    reseed,
  }
}
