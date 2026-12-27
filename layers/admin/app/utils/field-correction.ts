import type { InjectionKey } from 'vue'
import { correctRedirectAddress } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import type { CorrectedInput } from '../composables/useCorrectedInput'

/** How a text field of the form corrects what was typed, by its key; a field without an entry keeps it. */
export const fieldCorrectionKey = Symbol('kestrel.fieldCorrection') as InjectionKey<
  (fieldKey: string) => CorrectedInput | undefined
>

const REDIRECT_ADDRESSES: Readonly<Record<string, CorrectedInput>> = {
  from: { kind: 'from', correct: (value) => correctRedirectAddress(value, 'from') },
  to: { kind: 'to', correct: (value) => correctRedirectAddress(value, 'to') },
}

/** The addresses of a redirect rule. */
export const redirectCorrection = (fieldKey: string): CorrectedInput | undefined => REDIRECT_ADDRESSES[fieldKey]
