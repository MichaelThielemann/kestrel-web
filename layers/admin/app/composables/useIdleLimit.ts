/** When the idle limit ends the session as the admin last read it, and the limit in minutes; `null` while no idle limit is known. */
export interface IdleLimit {
  endsAt: number
  minutes: number
}

/** The idle limit the sign-in redirect of a 401 reads, to tell an idle sign-out from any other ended session. */
export function useIdleLimit() {
  return useState<IdleLimit | null>('kestrel-idle-limit', () => null)
}

/** The minutes to name on the sign-in page when `limit` has run out at `now` (a second of slack for the server's clock), else `undefined`. */
export function idleMinutesReached(limit: IdleLimit | null, now: number): number | undefined {
  return limit !== null && now >= limit.endsAt - 1000 ? limit.minutes : undefined
}
