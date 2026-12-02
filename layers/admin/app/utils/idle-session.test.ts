import { describe, expect, it } from 'vitest'
import { countdownText, isSessionTimes, sessionActivityOf, warningLeadSeconds } from './idle-session'

describe('idle session helpers', () => {
  it('warns two minutes ahead, or a third of a shorter limit ahead', () => {
    expect(warningLeadSeconds(900)).toBe(120)
    expect(warningLeadSeconds(360)).toBe(120)
    expect(warningLeadSeconds(180)).toBe(60)
    expect(warningLeadSeconds(120)).toBe(40)
  })

  it('counts human input unless the setting says requests', () => {
    expect(sessionActivityOf('requests')).toBe('requests')
    expect(sessionActivityOf('interaction')).toBe('interaction')
    expect(sessionActivityOf('')).toBe('interaction')
    expect(sessionActivityOf(undefined)).toBe('interaction')
  })

  it('reads only the session times answer', () => {
    expect(isSessionTimes({ remainingSeconds: 10, idleTimeoutSeconds: 900, idleRemainingSeconds: 5 })).toBe(true)
    expect(isSessionTimes({ remainingSeconds: 10, idleTimeoutSeconds: null, idleRemainingSeconds: null })).toBe(true)
    expect(isSessionTimes({ remainingSeconds: '10', idleTimeoutSeconds: null, idleRemainingSeconds: null })).toBe(false)
    expect(isSessionTimes(null)).toBe(false)
  })

  it('writes a countdown as minutes and two-digit seconds', () => {
    expect(countdownText(120)).toBe('2:00')
    expect(countdownText(65)).toBe('1:05')
    expect(countdownText(0.2)).toBe('0:01')
    expect(countdownText(-3)).toBe('0:00')
  })
})
