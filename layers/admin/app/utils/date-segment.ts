/** The text a date field shows for a segment: day and month padded to two digits (`1` reads `01`), every other part as given. */
export function segmentText(part: string, value: string): string {
  return (part === 'day' || part === 'month') && /^\d$/.test(value) ? `0${value}` : value
}
