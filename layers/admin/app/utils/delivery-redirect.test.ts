import { describe, expect, it } from 'vitest'
import { redirectedAddress } from './delivery-redirect'

describe('redirectedAddress', () => {
  it('reads the path of a render that was answered with a redirect', () => {
    expect(redirectedAddress('renderer/nuxt: /ueber-uns responded 301, redirecting to /neu')).toBe('/ueber-uns')
  })

  it.each([null, undefined, '', 'renderer/nuxt: /a responded 500', 'timed out'])('finds nothing in %s', (error) => {
    expect(redirectedAddress(error)).toBeUndefined()
  })
})
