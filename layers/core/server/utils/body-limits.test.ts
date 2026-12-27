import { describe, expect, it } from 'vitest'
import { assertBufferedBodyRoom, bodyLimits } from './body-limits'

describe('bodyLimits', () => {
  it("leaves Kestrel's defaults in place for unset, empty and zero values", () => {
    expect(bodyLimits(undefined)).toEqual({})
    expect(bodyLimits({ maxJsonBodyBytes: 0, jsonBodyReadTimeoutMs: 0 })).toEqual({})
    expect(bodyLimits({ maxJsonBodyBytes: '', jsonBodyReadTimeoutMs: ' ' })).toEqual({})
    expect(bodyLimits({ maxBufferedBodyBytes: 0 })).toEqual({})
    expect(bodyLimits({ maxBufferedBodyBytes: '' })).toEqual({})
  })

  it('passes whole numbers, also from environment strings', () => {
    expect(bodyLimits({ maxJsonBodyBytes: 4194304, jsonBodyReadTimeoutMs: '60000' })).toEqual({
      maxJsonBodyBytes: 4194304,
      jsonBodyReadTimeoutMs: 60000,
    })
    expect(bodyLimits({ maxBufferedBodyBytes: '10485760' })).toEqual({ maxBufferedBodyBytes: 10485760 })
  })

  it('refuses a value that is not a whole number of 0 or more, naming the variable', () => {
    expect(() => bodyLimits({ maxJsonBodyBytes: '1MiB' })).toThrow(/NUXT_KESTREL_LIMITS_MAX_JSON_BODY_BYTES/)
    expect(() => bodyLimits({ jsonBodyReadTimeoutMs: -1 })).toThrow(/NUXT_KESTREL_LIMITS_JSON_BODY_READ_TIMEOUT_MS/)
    expect(() => bodyLimits({ jsonBodyReadTimeoutMs: 1.5 })).toThrow(/whole number/)
    expect(() => bodyLimits({ maxBufferedBodyBytes: '56MiB' })).toThrow(/NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES/)
  })
})

describe('assertBufferedBodyRoom', () => {
  const MiB = 1024 * 1024

  it('accepts the default, and a value that fits one upload beside 4 JSON bodies', () => {
    expect(() => assertBufferedBodyRoom({}, 6 * MiB)).not.toThrow()
    expect(() => assertBufferedBodyRoom({ maxBufferedBodyBytes: 10 * MiB }, 6 * MiB)).not.toThrow()
    expect(() =>
      assertBufferedBodyRoom({ maxBufferedBodyBytes: 8 * MiB, maxJsonBodyBytes: MiB / 2 }, 6 * MiB),
    ).not.toThrow()
  })

  it('refuses a smaller value, naming the variable, the cause, the smallest valid value and the value it got', () => {
    expect(() => assertBufferedBodyRoom({ maxBufferedBodyBytes: 10 * MiB - 1 }, 6 * MiB)).toThrow(
      'limits: maxBufferedBodyBytes (NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES) has no room for one upload beside the requests without a file: must be at least 10485760 (maxBodyBytes plus 4 times maxJsonBodyBytes), got 10485759',
    )
  })

  it("counts Kestrel's own body limit where no module takes uploads", () => {
    expect(() => assertBufferedBodyRoom({ maxBufferedBodyBytes: 14 * MiB }, undefined)).not.toThrow()
    expect(() => assertBufferedBodyRoom({ maxBufferedBodyBytes: 14 * MiB - 1 }, undefined)).toThrow(/at least 14680064/)
  })
})
