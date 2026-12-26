import { Parser } from 'htmlparser2'
import { cleaningGuard, MarkupRefused } from '@michaelthielemann/kestrel-contracts/helpers/markup'

/** Whether `html` is within the limits the server reads a text to, counted as there: with the parser of its sanitizer. */
export function isWithinMarkupLimits(html: string): boolean {
  const { onOpenTag, onCloseTag } = cleaningGuard()
  try {
    new Parser({ onopentag: onOpenTag, onclosetag: onCloseTag }).end(html)
    return true
  } catch (error) {
    if (error instanceof MarkupRefused) return false
    throw error
  }
}
