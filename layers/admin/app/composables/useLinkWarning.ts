import { computed, ref, type Ref } from 'vue'
import type { LinkType } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { spokenText } from '../utils/display-text'
import { linkAddressHint } from '../utils/link-correction'
import { causeAndFix } from '../utils/validation-text'

/** What a link field has on screen, and how it is named. */
export interface LinkWarningSource {
  type: Ref<LinkType>
  email: Ref<string>
  tel: Ref<string>
  /** What no save writes: the text or the anchor of a link without an address, or the anchor another type leaves out. */
  unaddressed: Ref<'text' | 'anchor' | 'dropped' | null>
  viewOnly: Ref<boolean>
  name: () => string
}

const LOSS_KEYS = {
  address: { text: 'ask.changes.lostText', anchor: 'ask.changes.lostAnchor' },
  entry: { text: 'ask.changes.lostTextEntry', anchor: 'ask.changes.lostAnchorEntry' },
} as const

/** What a link field warns about and says aloud. A hint about the form of an address waits until the field is left. */
export function useLinkWarning({ type, email, tel, unaddressed, viewOnly, name }: LinkWarningSource) {
  const { t } = useT()
  const typing = ref(false)
  const left = ref(false)

  const lost = computed(() => {
    const what = unaddressed.value
    if (what === null) return ''
    if (what === 'dropped') return causeAndFix(t, t('field.link.anchorDropped'), t('field.link.internalFix'))
    if (type.value === 'internal') return causeAndFix(t, t(`field.link.${what}NoEntry`), t('field.link.entryFix'))
    return causeAndFix(t, t(`field.link.${what}Unaddressed`), t('field.link.addressFix'))
  })
  const hinted = computed(() => {
    if (typing.value || viewOnly.value) return undefined
    if (type.value === 'email') return linkAddressHint(t, email.value, 'email')
    return type.value === 'tel' ? linkAddressHint(t, tel.value, 'tel') : undefined
  })
  const own = computed(() => lost.value || hinted.value)
  const announcement = computed(() => {
    const said = lost.value || (left.value ? hinted.value : '')
    return viewOnly.value || !said ? '' : `${name()}: ${spokenText(said)}`
  })

  const loss = (): string | undefined => {
    const what = unaddressed.value
    if (what === null) return undefined
    const key =
      what === 'dropped' ? 'ask.changes.lostDropped' : LOSS_KEYS[type.value === 'internal' ? 'entry' : 'address'][what]
    return t(key, { field: name() })
  }

  return {
    loss,
    warning: own,
    announcement,
    typed: () => {
      typing.value = true
    },
    leave: () => {
      typing.value = false
      left.value = true
    },
  }
}
