import { describe, expect, it } from 'vitest'
import { noteLeftOut, wasLeftOut } from './left-out-blocks'

describe('blocks the server left out', () => {
  it('are known to the browser while it hydrates the page', () => {
    const payload = {}
    noteLeftOut({ payload }, '2')
    noteLeftOut({ payload }, '3.left.1')

    expect(wasLeftOut({ payload, isHydrating: true }, '2')).toBe(true)
    expect(wasLeftOut({ payload, isHydrating: true }, '3.left.1')).toBe(true)
    expect(wasLeftOut({ payload, isHydrating: true }, '1')).toBe(false)
    expect(wasLeftOut({ payload, isHydrating: false }, '2')).toBe(false)
  })

  it('add nothing to the payload of a whole page', () => {
    const payload = {}
    expect(wasLeftOut({ payload, isHydrating: true }, '1')).toBe(false)
    expect(payload).toEqual({})
  })
})
