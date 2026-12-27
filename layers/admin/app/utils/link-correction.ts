import { correctLinkAddress, type LinkAddressPart } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { causeAndFix } from './validation-text'
import type { Translate } from '../actions/types'
import type { CorrectedInput } from '../composables/useCorrectedInput'

/** The part of a link's address as the server stores it. */
export const linkCorrection = (part: LinkAddressPart): CorrectedInput => ({
  ...(part === 'hash' ? { kind: 'anchor' as const } : {}),
  correct: (value) => correctLinkAddress(value, part),
})

/** What an e-mail address or a phone number lacks to be one, with what to do about it. The server takes it either way. */
export function linkAddressHint(t: Translate, value: string, part: 'email' | 'tel'): string | undefined {
  if (value.trim() === '') return undefined
  const address = value.split('?', 1)[0] ?? ''
  if (part === 'tel' ? /\p{Nd}/u.test(value) : /.@./u.test(address)) return undefined
  const cause = part === 'email' && address.includes('@') ? 'emailPartial' : part
  return causeAndFix(t, t(`field.link.hint.${cause}`), t(`field.link.hint.${part}Fix`))
}
