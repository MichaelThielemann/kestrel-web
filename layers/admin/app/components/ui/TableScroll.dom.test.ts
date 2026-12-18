import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { de } from '#kestrel-admin/i18n/de'
import { en } from '#kestrel-admin/i18n/en'
import TableScroll from './TableScroll.vue'

const original = {
  scrollWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth'),
  clientWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth'),
}

function widths(scrollWidth: number, clientWidth: number) {
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get: () => scrollWidth })
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => clientWidth })
}

describe('KestrelUiTableScroll', () => {
  afterEach(() => {
    if (original.scrollWidth) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', original.scrollWidth)
    if (original.clientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', original.clientWidth)
  })

  it('is a plain wrapper without a hint or a tab stop while the table fits', async () => {
    widths(400, 400)
    const wrapper = await mountSuspended(TableScroll, { props: { label: 'Seiten' }, slots: { default: () => 'table' } })
    const region = wrapper.get('.ui-table-scroll__region')

    expect(wrapper.find('.ui-table-scroll__hint').exists()).toBe(false)
    expect(region.attributes('role')).toBeUndefined()
    expect(region.attributes('tabindex')).toBeUndefined()
    wrapper.unmount()
  })

  it('shows a visible hint and becomes a labelled, focusable region when the table is wider', async () => {
    widths(900, 390)
    const wrapper = await mountSuspended(TableScroll, { props: { label: 'Seiten' }, slots: { default: () => 'table' } })
    const region = wrapper.get('.ui-table-scroll__region')

    const hint = wrapper.get('.ui-table-scroll__hint').text()
    expect([en['table.scrollHint'], de['table.scrollHint']]).toContain(hint)
    expect(region.attributes('role')).toBe('region')
    expect(region.attributes('tabindex')).toBe('0')
    expect(region.attributes('aria-label')).toBe('Seiten')
    expect(region.attributes('data-fade-end')).toBeDefined()
    expect(region.attributes('data-fade-start')).toBeUndefined()
    wrapper.unmount()
  })

  it('fades the leading edge once scrolled and drops the trailing fade at the end', async () => {
    widths(900, 390)
    const wrapper = await mountSuspended(TableScroll, { props: { label: 'Seiten' }, slots: { default: () => 'table' } })
    const region = wrapper.get('.ui-table-scroll__region')

    region.element.scrollLeft = 510
    await region.trigger('scroll')

    expect(region.attributes('data-fade-start')).toBeDefined()
    expect(region.attributes('data-fade-end')).toBeUndefined()
    wrapper.unmount()
  })
})
