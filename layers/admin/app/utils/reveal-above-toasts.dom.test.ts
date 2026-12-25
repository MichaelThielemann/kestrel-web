import { afterEach, describe, expect, it, vi } from 'vitest'
import { afterToastsPainted, revealAboveToasts } from './reveal-above-toasts'

function rect(top: number, height: number, left = 0, width = 300): DOMRect {
  return { top, bottom: top + height, left, right: left + width, width, height, x: left, y: top, toJSON: () => ({}) }
}

function setup(fieldTop: number, toastTop: number | null) {
  const scroller = document.createElement('div')
  scroller.style.overflowY = 'auto'
  const field = document.createElement('div')
  field.className = 'ui-field'
  const input = document.createElement('input')
  field.append(input)
  scroller.append(field)
  document.body.append(scroller)
  Object.defineProperty(scroller, 'scrollHeight', { configurable: true, get: () => 1000 })
  Object.defineProperty(scroller, 'clientHeight', { configurable: true, get: () => 800 })
  field.getBoundingClientRect = () => rect(fieldTop, 60)
  field.scrollIntoView = () => {}
  if (toastTop !== null) {
    const region = document.createElement('div')
    region.className = 'ui-toasts'
    const toast = document.createElement('div')
    toast.className = 'ui-toast'
    toast.getBoundingClientRect = () => rect(toastTop, 48)
    region.append(toast)
    document.body.append(region)
  }
  return { scroller, input }
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('revealAboveToasts', () => {
  it('leaves the scroll alone when the field is in view and nothing is drawn over it', async () => {
    const { input } = setup(200, null)
    const field = input.closest<HTMLElement>('.ui-field')
    const scrollIntoView = vi.fn()
    if (field) field.scrollIntoView = scrollIntoView
    let hit: Element = input
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => hit })
    await revealAboveToasts(input)
    expect(scrollIntoView).not.toHaveBeenCalled()

    hit = document.body
    await revealAboveToasts(input)
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
    Reflect.deleteProperty(document, 'elementFromPoint')
  })

  it('scrolls a field with its message up until the toast no longer covers it', async () => {
    const { scroller, input } = setup(760, 780)
    scroller.scrollTop = 100
    await revealAboveToasts(input)
    expect(scroller.scrollTop).toBe(100 + 760 + 60 + 8 - 780)
  })

  it('never scrolls a field out at the top, where the toasts leave no room for it', async () => {
    const { scroller, input } = setup(150, 20)
    scroller.getBoundingClientRect = () => rect(50, 800)
    await revealAboveToasts(input)
    expect(scroller.scrollTop).toBe(150 - 50)
  })

  it('adds room at the end of the container when the field sits too close to it', async () => {
    const { scroller, input } = setup(760, 780)
    scroller.scrollTop = 200
    await revealAboveToasts(input)
    expect(scroller.style.paddingBottom).toBe(`${48 - 0}px`)
  })

  it('takes the added room away again once the last toast has left', async () => {
    const { scroller, input } = setup(760, 780)
    scroller.style.paddingBottom = '4px'
    scroller.scrollTop = 200
    await revealAboveToasts(input)
    expect(scroller.style.paddingBottom).not.toBe('4px')
    document.querySelector('.ui-toast')?.remove()
    await vi.waitFor(() => expect(scroller.style.paddingBottom).toBe('4px'))
  })

  it('leaves the scroll position alone when no toast covers the field', async () => {
    const { scroller, input } = setup(300, 780)
    scroller.scrollTop = 50
    await revealAboveToasts(input)
    expect(scroller.scrollTop).toBe(50)
    expect(scroller.style.paddingBottom).toBe('')
  })

  it('drops a reveal that a later one overtook while the scroll settled', async () => {
    const { scroller, input } = setup(760, 780)
    scroller.scrollTop = 100
    const first = revealAboveToasts(input)
    const second = revealAboveToasts(input)
    await Promise.all([first, second])
    expect(scroller.scrollTop).toBe(100 + 760 + 60 + 8 - 780)
  })

  it('measures the field once its scroll has settled', async () => {
    const { scroller, input } = setup(760, 780)
    const field = input.closest<HTMLElement>('.ui-field')
    let reads = 0
    if (field) field.getBoundingClientRect = () => rect(reads < 5 ? 900 - 10 * reads++ : 760, 60)
    scroller.scrollTop = 100
    void revealAboveToasts(input)
    await vi.waitFor(() => expect(scroller.scrollTop).toBe(100 + 760 + 60 + 8 - 780), { timeout: 2000 })
  })
})

describe('afterToastsPainted', () => {
  it('runs after the second animation frame, not before', async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const run = vi.fn()
    afterToastsPainted(run)
    expect(run).not.toHaveBeenCalled()
    await frame()
    expect(run).not.toHaveBeenCalled()
    await frame()
    expect(run).toHaveBeenCalledTimes(1)
  })
})
