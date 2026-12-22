/** The text a date field shows for a segment: day and month padded to two digits (`1` reads `01`), every other part as given. */
export function segmentText(part: string, value: string): string {
  return (part === 'day' || part === 'month') && /^\d$/.test(value) ? `0${value}` : value
}

/** The attributes that name a date segment in the admin's language, and say of an unfilled one that it is empty. */
export function segmentNames(part: string, value: string, t: (key: string) => string): Record<string, string> {
  if (part === 'literal') return {}
  return { 'aria-label': t(`datePicker.segment_${part}`), ...(/\d/.test(value) ? {} : { 'aria-valuetext': t('datePicker.empty') }) }
}
