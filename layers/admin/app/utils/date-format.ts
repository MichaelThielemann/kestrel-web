/** The one date-and-time style of the admin, shared by every table, list and status line. */
export const ADMIN_DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'medium' }

/** The admin's date without a time, for a value that has no meaningful time of day. */
export const ADMIN_DATE: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: '2-digit' }
