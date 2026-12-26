import type { DisplayText } from './display-text'

/** A statement below a control, which names it by `id` as its description. */
export interface MessageLine {
  id: string
  tone: 'error' | 'warning'
  text: DisplayText
}
