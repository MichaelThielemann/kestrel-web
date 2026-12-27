import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import ReferenceList from './ReferenceList.vue'
import { keyboardFocus } from '../../utils/__fixtures__/keyboard-focus'

const items = [
  { key: 'a', label: 'Startseite', to: '/admin/pages/p1' },
  { key: 'b', label: 'Test', to: '/admin/pages/p2' },
  { key: 'c', label: 'Kontakt', to: '/admin/pages/p3' },
]

describe('KestrelUiReferenceList', () => {
  it('shows each entry as a link chip to its target, in a list', async () => {
    const wrapper = await mountSuspended(ReferenceList, { props: { items } })

    expect(wrapper.get('ul').attributes('role')).toBe('list')
    expect(wrapper.get('ul').classes()).not.toContain('ui-row-list')
    const links = wrapper.findAll('a.ui-reference-list__chip')
    expect(links.map((a) => a.text())).toEqual(['Startseite', 'Test', 'Kontakt'])
    expect(links.map((a) => a.attributes('href'))).toEqual(['/admin/pages/p1', '/admin/pages/p2', '/admin/pages/p3'])
    expect(links[0]?.attributes('title')).toBeUndefined()
  })

  it('draws each entry as a full-width row with an arrow instead of a chip in the rows variant', async () => {
    const wrapper = await mountSuspended(ReferenceList, { props: { items, variant: 'rows' } })

    expect(wrapper.get('ul').classes()).toContain('ui-reference-list--rows')
    expect(wrapper.get('ul').classes()).toContain('ui-row-list')
    expect(wrapper.get('ul').classes()).toContain('ui-row-list--plain')
    const link = wrapper.get('a.ui-reference-list__chip')
    expect(link.text()).toBe('Startseite')
    expect(link.findAll('[data-icon]').map((icon) => icon.attributes('data-icon'))).toEqual(['chevron-right'])
    expect(link.element.lastElementChild?.getAttribute('data-icon')).toBe('chevron-right')
  })

  it('draws an entry without a target as text in the rows variant, with no arrow that promises a page', async () => {
    const wrapper = await mountSuspended(ReferenceList, {
      props: { items: [{ key: 'gone', label: 'Gone' }], variant: 'rows' },
    })

    const entry = wrapper.get('.ui-reference-list__chip')
    expect(entry.element.tagName).toBe('SPAN')
    expect(entry.find('[data-icon]').exists()).toBe(false)
  })

  it('lets a file name break only behind its separators and adds no hyphen to it', async () => {
    const file = 'Gruppenfoto_Sommerfest_2026-07-14_final.png'
    const wrapper = await mountSuspended(ReferenceList, {
      props: {
        items: [
          { key: 'a', label: file },
          { key: 'b', label: 'Sommerfest im Hafen' },
        ],
      },
    })

    const [name, title] = wrapper.findAll('.ui-reference-list__label')
    expect(name?.element.innerHTML.replace(/<!--.*?-->/g, '').split('<wbr>')).toEqual([
      'Gruppenfoto_',
      'Sommerfest_',
      '2026-',
      '07-',
      '14_',
      'final.',
      'png',
    ])
    expect(name?.classes()).toContain('ui-reference-list__label--name')
    expect(title?.classes()).not.toContain('ui-reference-list__label--name')
  })

  it('keeps the detail of an entry in one line box with its label', async () => {
    const wrapper = await mountSuspended(ReferenceList, {
      props: { items: [{ key: 'a', label: 'Startseite', to: '/admin/pages/a', detail: 'DE' }], variant: 'rows' },
    })

    const label = wrapper.get('.ui-reference-list__label')
    expect(label.element.parentElement?.classList.contains('ui-reference-list__text')).toBe(true)
    expect(wrapper.get('.ui-reference-list__detail').element.parentElement).toBe(label.element.parentElement)
  })

  it('collapses entries past the limit into a count', async () => {
    const wrapper = await mountSuspended(ReferenceList, { props: { items, limit: 2 } })

    expect(wrapper.findAll('a')).toHaveLength(2)
    expect(wrapper.get('.ui-reference-list__more').text()).toBe(en['refs.referencedByMore'].replace('{n}', '1'))
  })

  it('shows no count when everything fits', async () => {
    const wrapper = await mountSuspended(ReferenceList, { props: { items, limit: 3 } })

    expect(wrapper.find('.ui-reference-list__more').exists()).toBe(false)
  })

  it('puts a label in the same flow as the chips and names the hidden entries in the count', async () => {
    const wrapper = await mountSuspended(ReferenceList, {
      props: { items, limit: 1, label: 'Used on', extra: 3 },
      attachTo: document.body,
    })

    expect(wrapper.get('ul').element.firstElementChild?.textContent).toBe('Used on')
    const more = wrapper.get('.ui-reference-list__more')
    expect(more.text()).toBe(en['refs.referencedByMore'].replace('{n}', '5'))
    expect(more.attributes('title')).toBeUndefined()
    await keyboardFocus(more.get('[tabindex="0"]'))
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain('Test, Kontakt'))
    wrapper.unmount()
  })

  it('opens the entries past the limit below the first ones as links', async () => {
    const wrapper = await mountSuspended(ReferenceList, {
      props: { items, limit: 1, unfolds: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(wrapper.findAll('a')).toHaveLength(1)
    const more = wrapper.get<HTMLDetailsElement>('details')
    expect(more.get('summary').text()).toBe(en['refs.referencedByMore'].replace('{n}', '2'))
    more.element.open = true
    await vi.waitFor(() =>
      expect(wrapper.findAll('a').map((link) => link.attributes('href'))).toEqual(items.map((item) => item.to)),
    )
    expect(more.get('summary').text()).toBe(en['refs.referencedByMore'].replace('{n}', '2'))
  })
})
