/** The one date-and-time style of the admin, shared by every table, list and status line. */
export const ADMIN_DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'medium' }

/** A date and time to the minute, for a deadline an editor plans around. */
export const ADMIN_DATE_MINUTE: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }

/** The admin's date without a time, for a value that has no meaningful time of day. */
export const ADMIN_DATE: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: '2-digit' }

/** The time of day to the minute, where the day is said already or is today. */
export const ADMIN_TIME: Intl.DateTimeFormatOptions = { timeStyle: 'short' }
