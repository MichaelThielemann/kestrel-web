import type { IconName } from './icons'

/** The four tones of a notice: an alert, a toast or a status text. */
export type NoticeTone = 'info' | 'success' | 'warning' | 'error'

/** The icon each tone shows next to its text, so the tone is never carried by colour alone. */
export const noticeIcon: Record<NoticeTone, IconName> = {
  info: 'info',
  success: 'circle-check',
  warning: 'triangle-alert',
  error: 'circle-x',
}
