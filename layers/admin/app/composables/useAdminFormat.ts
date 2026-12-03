import { humanizeSize } from '../utils/library'
import { useT } from '#kestrel-admin/composables/useT'

function formatterFor(lang: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat(lang, options)
  } catch {
    return new Intl.DateTimeFormat('en', options)
  }
}

/** Date, time and size formatting in the admin language, which can change while the admin is open. */
export function useAdminFormat() {
  const { lang } = useT()
  const dateTime = computed(() => formatterFor(lang.value, { dateStyle: 'medium', timeStyle: 'medium' }))
  const dateTimeZone = computed(() => formatterFor(lang.value, { year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' }))
  const date = computed(() => formatterFor(lang.value, { year: 'numeric', month: 'short', day: '2-digit' }))
  return {
    lang,
    formatDateTime: (ms: number) => dateTime.value.format(new Date(ms)),
    formatDateTimeZone: (ms: number) => dateTimeZone.value.format(new Date(ms)),
    formatDate: (ms: number) => date.value.format(new Date(ms)),
    formatSize: (bytes: number) => humanizeSize(bytes, lang.value),
  }
}
