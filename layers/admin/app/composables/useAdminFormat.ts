import { humanizeSize } from '../utils/library'

function formatterFor(lang: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat(lang, options)
  } catch {
    return new Intl.DateTimeFormat(undefined, options)
  }
}

/** Date, time and size formatting in the admin language, which can change while the admin is open. */
export function useAdminFormat() {
  const { lang } = useT()
  const dateTime = computed(() => formatterFor(lang.value, { dateStyle: 'medium', timeStyle: 'medium' }))
  const date = computed(() => formatterFor(lang.value, { year: 'numeric', month: 'short', day: '2-digit' }))
  return {
    lang,
    formatDateTime: (ms: number) => dateTime.value.format(new Date(ms)),
    formatDate: (ms: number) => date.value.format(new Date(ms)),
    formatSize: (bytes: number) => humanizeSize(bytes, lang.value),
  }
}
