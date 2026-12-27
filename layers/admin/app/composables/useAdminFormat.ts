import { humanizeSize } from '../utils/library'
import { ADMIN_DATE, ADMIN_DATE_MINUTE, ADMIN_DATE_TIME, ADMIN_TIME } from '../utils/date-format'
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
  const dateTime = computed(() => formatterFor(lang.value, ADMIN_DATE_TIME))
  const dateTimeZone = computed(() =>
    formatterFor(lang.value, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    }),
  )
  const dateTimeZoneMs = computed(() =>
    formatterFor(lang.value, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      fractionalSecondDigits: 3,
      timeZoneName: 'short',
    }),
  )
  const moment = computed(() =>
    formatterFor(lang.value, {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }),
  )
  const date = computed(() => formatterFor(lang.value, ADMIN_DATE))
  const dateMinute = computed(() => formatterFor(lang.value, ADMIN_DATE_MINUTE))
  const time = computed(() => formatterFor(lang.value, ADMIN_TIME))
  return {
    lang,
    formatDateTime: (ms: number) => dateTime.value.format(new Date(ms)),
    formatDateTimeZone: (ms: number) => (ms % 1000 === 0 ? dateTimeZone : dateTimeZoneMs).value.format(new Date(ms)),
    formatMoment: (ms: number) => moment.value.format(new Date(ms)),
    formatDate: (ms: number) => date.value.format(new Date(ms)),
    formatDateMinute: (ms: number) => dateMinute.value.format(new Date(ms)),
    formatTime: (ms: number) => time.value.format(new Date(ms)),
    formatSize: (bytes: number) => humanizeSize(bytes, lang.value),
  }
}
