import { describe, expect, it } from 'vitest'
import { deliveryReference } from './delivery-reference'

describe('deliveryReference', () => {
  it('reads a run id', () => {
    expect(deliveryReference('render failed (66d8c99e-3469-43c5-a883-c9749681133c)')).toBe(
      '66d8c99e-3469-43c5-a883-c9749681133c',
    )
  })

  it('reads a request id of twelve hex characters', () => {
    expect(deliveryReference('upstream said 502, request 55fbd20024f0')).toBe('55fbd20024f0')
  })

  it('names nothing for a reason without an id, also for hex-looking words and longer digit runs', () => {
    expect(deliveryReference('renderer/nuxt: /about responded 404')).toBeUndefined()
    expect(deliveryReference('deadbeef failed')).toBeUndefined()
    expect(deliveryReference('timestamp 1796199941315123')).toBeUndefined()
    expect(deliveryReference(null)).toBeUndefined()
  })
})
