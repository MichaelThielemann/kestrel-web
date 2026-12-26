import type { InjectionKey, Ref } from 'vue'

/** What the input inside a field says about the text just pasted into it; `null` while the field listens and there is nothing to say, `undefined` before that. */
export const pasteNoteKey: InjectionKey<Ref<string | null | undefined>> = Symbol('kestrel-paste-note')

/** Whether a one-line input replaces line breaks of `text` with spaces; it drops those at the end without a trace. */
export const breaksInside = (text: string): boolean => /[\r\n]/.test(text.replace(/[\r\n]+$/, ''))
