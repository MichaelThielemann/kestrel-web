import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import type { FieldOption } from '../../utils/field-component'
import { viewOnlyKey } from '../../composables/useViewOnly'
import Combobox from './Combobox.vue'

const home: FieldOption = { value: 'home', label: 'Startseite' }
const about: FieldOption = { value: 'about', label: 'Über uns', hint: 'Entwurf' }
const options: FieldOption[] = [home, { value: 'news', label: 'News' }, about, { value: 'imprint', label: 'Impressum' }]

async function mountBox(props: Record<string, unknown> = {}, viewOnly = false) {
  const wrapper = await mountSuspended(Combobox, {
    props: { options, selected: [], modelValue: null, ...props },
    attachTo: document.body,
    global: { provide: { [viewOnlyKey as symbol]: ref(viewOnly) } },
  })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

async function mountOpen(props: Record<string, unknown> = {}) {
  const wrapper = await mountBox(props)
  await wrapper.get('.ui-combobox__trigger').trigger('click')
  await vi.waitFor(() => expect(document.body.querySelectorAll('[role="option"]').length).toBeGreaterThan(0))
  return wrapper
}

const items = () => [...document.body.querySelectorAll<HTMLElement>('[role="option"]')]
const searchInput = () => document.body.querySelector<HTMLInputElement>('.ui-combobox__search-input')

async function type(term: string) {
  const input = searchInput()
  if (!input) throw new Error('no search input')
  input.value = term
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}

async function press(key: string) {
  searchInput()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await nextTick()
}

describe('KestrelUiCombobox trigger and list', () => {
  it('shows the chosen record on the field, not a search input, and the search in the open popover', async () => {
    const wrapper = await mountBox({ selected: [home], modelValue: 'home', inputId: 'picker' })
    const trigger = wrapper.get('.ui-combobox__trigger')
    expect(trigger.element.tagName).toBe('BUTTON')
    expect(trigger.attributes('role')).toBe('combobox')
    expect(trigger.attributes('id')).toBe('picker')
    expect(trigger.text()).toBe('Startseite')
    expect(wrapper.find('input').exists()).toBe(false)
    await trigger.trigger('click')
    await vi.waitFor(() => expect(searchInput()).not.toBeNull())
    expect(trigger.attributes('aria-expanded')).toBe('true')
  })

  it('names the field after the given label, as a combobox takes no name from its text', async () => {
    const wrapper = await mountBox({ ariaLabel: 'Search entries' })
    expect(wrapper.get('.ui-combobox__trigger').attributes('aria-label')).toBe('Search entries')
  })

  it('offers a line break after the slashes and underscores of a name when asked to', async () => {
    const zones: FieldOption[] = [{ value: 'a', label: 'America/Argentina/La_Rioja' }]
    await mountOpen({ options: zones, selected: zones, modelValue: 'a', breakNames: true })
    const option = items()[0]!
    expect(option.textContent).toContain('America/Argentina/La_Rioja')
    expect(option.querySelectorAll('wbr')).toHaveLength(3)
    expect(document.body.querySelector('.ui-combobox__value')!.querySelectorAll('wbr')).toHaveLength(3)
  })

  it('offers no line break where a match ends inside a word, and keeps the one before a match', async () => {
    const zones: FieldOption[] = [{ value: 'a', label: 'America/Argentina/Rio Gallegos' }]
    await mountOpen({ options: zones, breakNames: true })
    await type('argentina/r')
    const title = items()[0]!.querySelector('.ui-combobox__title')!
    expect(title.innerHTML.replaceAll(/<!--.*?-->|<\/?mark[^>]*>/g, '').trim()).toBe(
      'America/<wbr>Argentina/<wbr>Rio Gallegos',
    )
  })

  it('keeps the names whole without that', async () => {
    await mountOpen()
    expect(items()[0]!.querySelectorAll('wbr')).toHaveLength(0)
  })

  it('shows the placeholder while nothing is chosen, in a muted tone', async () => {
    const wrapper = await mountBox({ placeholder: 'Search records…' })
    expect(wrapper.get('.ui-combobox__value').text()).toBe('Search records…')
    expect(wrapper.get('.ui-combobox__value').classes()).toContain('ui-combobox__value--placeholder')
  })

  it('opens with the arrow keys on the field and focuses the search', async () => {
    const wrapper = await mountBox()
    await wrapper.get('.ui-combobox__trigger').trigger('keydown', { key: 'ArrowDown' })
    await vi.waitFor(() => expect(document.activeElement).toBe(searchInput()))
  })

  it('asks for the unfiltered list when it opens and for the filtered list while typing', async () => {
    const wrapper = await mountOpen()
    expect(wrapper.emitted('search')).toEqual([['']])
    await type('imp')
    expect(wrapper.emitted('search')).toEqual([[''], ['imp']])
  })

  it('chooses the active option with Enter after moving with the arrow keys, closes and reports the value', async () => {
    const wrapper = await mountOpen()
    expect(items()[0]?.getAttribute('data-active')).toBe('true')
    await press('ArrowDown')
    await press('ArrowDown')
    expect(items()[2]?.getAttribute('data-active')).toBe('true')
    expect(searchInput()?.getAttribute('aria-activedescendant')).toBe(items()[2]?.id)
    await press('Enter')
    expect(wrapper.emitted('update:modelValue')).toEqual([['about']])
    await vi.waitFor(() => expect(document.body.querySelector('[role="listbox"]')).toBeNull())
  })

  it('wraps the active option around at both ends', async () => {
    await mountOpen()
    await press('ArrowUp')
    expect(items().at(-1)?.getAttribute('data-active')).toBe('true')
    await press('ArrowDown')
    expect(items()[0]?.getAttribute('data-active')).toBe('true')
  })

  it('starts on the chosen record and marks it selected', async () => {
    await mountOpen({ selected: [about], modelValue: 'about' })
    expect(items()[2]?.getAttribute('data-active')).toBe('true')
    expect(items().map((el) => el.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true', 'false'])
  })

  it('chooses with the pointer', async () => {
    const wrapper = await mountOpen()
    items()[1]?.click()
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([['news']]))
  })

  it('closes with Escape without changing the value and returns the focus to the field', async () => {
    const wrapper = await mountOpen({ selected: [home], modelValue: 'home' })
    searchInput()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await vi.waitFor(() => expect(document.body.querySelector('[role="listbox"]')).toBeNull())
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('clears the chosen record from the clear button', async () => {
    const wrapper = await mountBox({ selected: [home], modelValue: 'home' })
    await wrapper.get('button[aria-label="Clear"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[null]])
  })
})

describe('KestrelUiCombobox hints', () => {
  it('shows the hint as a badge right behind the label of the option', async () => {
    await mountOpen()
    const item = items().find((el) => el.textContent?.includes('Über uns'))
    const badge = item?.querySelector('.ui-badge')
    expect(badge?.textContent).toBe('Entwurf')
    expect(badge?.getAttribute('data-variant')).toBe('muted')
    expect(badge?.previousElementSibling?.textContent?.trim()).toBe('Über uns')
  })

  it('shows no badge for an option without a hint', async () => {
    await mountOpen()
    const item = items().find((el) => el.textContent?.includes('Startseite'))
    expect(item?.querySelector('.ui-badge')).toBeNull()
    expect(document.body.querySelectorAll('[role="option"] .ui-badge')).toHaveLength(1)
  })

  it('names the option together with its hint for assistive technology', async () => {
    await mountOpen()
    const hinted = items().find((el) => el.textContent?.includes('Über uns'))
    const plain = items().find((el) => el.textContent?.includes('Startseite'))
    expect(hinted?.getAttribute('aria-label')).toBe('Über uns Entwurf')
    expect(plain?.getAttribute('aria-label')).toBeNull()
  })

  it('shows the hint of the chosen record on the field', async () => {
    const wrapper = await mountBox({ selected: [about], modelValue: 'about', describedby: 'picker-help' })
    const trigger = wrapper.get('.ui-combobox__trigger')
    expect(trigger.get('.ui-badge').text()).toBe('Entwurf')
    expect(trigger.attributes('aria-describedby')).toBe('picker-help')
  })

  it('shows the detail of the chosen entry on the field as text behind its name, without a badge', async () => {
    const berlin: FieldOption = { value: 'Europe/Berlin', label: 'Europe/Berlin', detail: 'UTC+01:00' }
    const wrapper = await mountOpen({ options: [berlin], selected: [berlin], modelValue: 'Europe/Berlin' })
    expect(wrapper.get('.ui-combobox__trigger').text()).toBe('Europe/Berlin UTC+01:00')
    expect(wrapper.get('.ui-combobox__trigger .ui-combobox__detail').text()).toBe('UTC+01:00')
    expect(items()[0]?.querySelector('.ui-combobox__detail')?.textContent).toBe('UTC+01:00')
    expect(document.querySelector('.ui-badge')).toBeNull()
  })

  it('shows no badge on the field when the chosen record has no hint', async () => {
    const wrapper = await mountBox({ selected: [home], modelValue: 'home' })
    expect(wrapper.find('.ui-combobox__trigger .ui-badge').exists()).toBe(false)
  })

  it('shows the hint on the chips of a multiple selection', async () => {
    const wrapper = await mountBox({ selected: [home, about], modelValue: ['home', 'about'], multiple: true })
    const chips = wrapper.findAll('.ui-combobox__chip')
    expect(chips[0]?.find('.ui-badge').exists()).toBe(false)
    expect(chips[1]?.get('.ui-badge').text()).toBe('Entwurf')
  })
})

describe('KestrelUiCombobox load failure', () => {
  const notes = () => [...document.body.querySelectorAll('.ui-combobox__note')].map((el) => el.textContent)

  it('shows the failure line instead of "No results" in the open list', async () => {
    const wrapper = await mountBox({ options: [], loadFailed: true })
    await wrapper.get('.ui-combobox__trigger').trigger('click')
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-combobox__failure')?.textContent).toContain('Could not load options'),
    )
    expect(notes()).toEqual([])
    expect(document.body.querySelector('[role="listbox"] .ui-combobox__failure')).toBeNull()
  })

  it('shows the error id of the failure in the open panel', async () => {
    const wrapper = await mountBox({
      options: [],
      loadFailed: true,
      loadError: { message: 'The server did not answer.', technical: [{ text: 'Error ID r-17' }] },
    })
    await wrapper.get('.ui-combobox__trigger').trigger('click')
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-combobox__failure .ui-message-lines__technical')?.textContent).toContain(
        'Error ID r-17',
      ),
    )
  })

  it('keeps the failure visible and described on the closed field and announces it', async () => {
    const wrapper = await mountBox({ options: [], loadFailed: true, describedby: 'picker-help' })
    const error = wrapper.get('.ui-combobox__error')
    expect(error.get('.ui-message-lines__message').text()).toBe('Could not load options.')
    expect(wrapper.get('.ui-combobox__trigger').attributes('aria-describedby')).toBe(
      `picker-help ${error.attributes('id')}`,
    )
    expect(wrapper.get('.ui-combobox__live').text()).toBe('Could not load options.')
  })

  it('shows the technical segment of the failure next to its message', async () => {
    const wrapper = await mountBox({
      options: [],
      loadFailed: true,
      loadError: { message: 'The server did not answer.', technical: [{ text: 'Error ID r-17' }] },
    })
    expect(wrapper.get('.ui-combobox__error .ui-message-lines__message').text()).toBe('The server did not answer.')
    expect(wrapper.get('.ui-combobox__error .ui-message-lines__technical').text()).toContain('Error ID r-17')
  })

  it('asks for a new load from the failure line and from the open list', async () => {
    const wrapper = await mountBox({ options: [], loadFailed: true })
    await wrapper.get('.ui-combobox__retry').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await wrapper.get('.ui-combobox__trigger').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('.ui-combobox__failure button')).not.toBeNull())
    document.body.querySelector<HTMLElement>('.ui-combobox__failure button')?.click()
    expect(wrapper.emitted('retry')).toHaveLength(2)
  })

  it('announces an empty result once the list is open, and loading while it loads', async () => {
    const wrapper = await mountBox({ options: [], loading: true })
    expect(wrapper.get('.ui-combobox__live').text()).toBe('')
    await wrapper.get('.ui-combobox__trigger').trigger('click')
    await vi.waitFor(() => expect(wrapper.get('.ui-combobox__live').text()).toBe('Loading…'))
    await wrapper.setProps({ loading: false })
    await vi.waitFor(() => expect(wrapper.get('.ui-combobox__live').text()).toBe('No results'))
  })

  it('shows no failure line without a failure', async () => {
    const wrapper = await mountBox()
    expect(wrapper.find('.ui-combobox__error').exists()).toBe(false)
  })

  it('shows "No results" for an empty list without a failure', async () => {
    const wrapper = await mountBox({ options: [] })
    await wrapper.get('.ui-combobox__trigger').trigger('click')
    await vi.waitFor(() => expect(notes()).toEqual(['No results']))
  })

  it('shows the loading line while the list loads', async () => {
    const wrapper = await mountBox({ options: [], loading: true })
    await wrapper.get('.ui-combobox__trigger').trigger('click')
    await vi.waitFor(() => expect(notes()).toEqual(['Loading…']))
  })
})

describe('KestrelUiCombobox placeholder labels', () => {
  it('shows a stand-in label of the chosen record in a muted tone', async () => {
    const wrapper = await mountBox({
      options: [],
      selected: [{ value: 'x', label: 'Entry not found', placeholder: true }],
      modelValue: 'x',
    })
    expect(wrapper.get('.ui-combobox__value').classes()).toContain('ui-combobox__value--placeholder')
  })

  it('leaves a real title in the normal tone', async () => {
    const wrapper = await mountBox({ selected: [home], modelValue: 'home' })
    expect(wrapper.get('.ui-combobox__value').classes()).not.toContain('ui-combobox__value--placeholder')
  })

  it('mutes the stand-in chip of a multiple selection only', async () => {
    const wrapper = await mountBox({
      selected: [home, { value: 'x', label: 'Loading…', placeholder: true }],
      modelValue: ['home', 'x'],
      multiple: true,
    })
    const chips = wrapper.findAll('.ui-combobox__chip')
    expect(chips[0]?.find('.ui-combobox__placeholder').exists()).toBe(false)
    expect(chips[1]?.find('.ui-combobox__placeholder').exists()).toBe(true)
  })
})

describe('KestrelUiCombobox warning and clear button', () => {
  it('marks the field frame with data-warning while warning is set', async () => {
    const wrapper = await mountBox({ warning: true })
    expect(wrapper.get('.ui-combobox__anchor').attributes('data-warning')).toBe('true')
  })

  const clear = (wrapper: Awaited<ReturnType<typeof mountBox>>) =>
    wrapper.findAll('button').filter((b) => b.attributes('aria-label') === 'Clear')

  it('offers to clear a chosen record', async () => {
    expect(clear(await mountBox({ modelValue: 'home', selected: [home] }))).toHaveLength(1)
  })

  it('offers no clear button while nothing is chosen', async () => {
    expect(clear(await mountBox({ modelValue: null }))).toHaveLength(0)
  })

  it('keeps the chip remove buttons, locked, on a disabled field', async () => {
    const wrapper = await mountBox({
      selected: [home, about],
      modelValue: ['home', 'about'],
      multiple: true,
      disabled: true,
    })
    const removes = wrapper.findAll('.ui-combobox__chip-remove')
    expect(removes).toHaveLength(2)
    for (const remove of removes) expect(remove.attributes('disabled')).toBeDefined()
  })

  it('keeps the clear button, locked, on a disabled field', async () => {
    const found = clear(await mountBox({ modelValue: 'home', selected: [home], disabled: true }))
    expect(found).toHaveLength(1)
    expect(found[0]!.attributes('disabled')).toBeDefined()
  })

  it('offers neither removing nor clearing in the read-only view', async () => {
    const many = await mountBox(
      { selected: [home, about], modelValue: ['home', 'about'], multiple: true, disabled: true },
      true,
    )
    expect(many.findAll('.ui-combobox__chip-remove')).toHaveLength(0)
    expect(many.findAll('.ui-combobox__chip')).toHaveLength(2)
    expect(clear(await mountBox({ modelValue: 'home', selected: [home], disabled: true }, true))).toHaveLength(0)
  })

  it('does not open a disabled field', async () => {
    const wrapper = await mountBox({ disabled: true })
    await wrapper.get('.ui-combobox__trigger').trigger('click')
    expect(document.body.querySelector('[role="listbox"]')).toBeNull()
  })
})

describe('KestrelUiCombobox search and groups', () => {
  it('emphasises the matching part of each label', async () => {
    await mountOpen()
    await type('im')
    const marks = [...document.body.querySelectorAll('.ui-combobox__match')].map((el) => el.textContent)
    expect(marks.length).toBeGreaterThan(0)
    expect(marks.every((m) => m?.toLowerCase() === 'im')).toBe(true)
  })

  it('shows no emphasis without a search term', async () => {
    await mountOpen()
    expect(document.body.querySelector('.ui-combobox__match')).toBeNull()
  })

  it('lists options under group headings, ungrouped options first without a heading', async () => {
    await mountOpen({
      options: [
        { value: 'a', label: 'Standard', group: 'General' },
        { value: 'b', label: 'Landing', group: 'Own' },
        { value: 'c', label: 'Contact' },
        { value: 'd', label: 'Imprint', group: 'General' },
      ],
    })
    const groups = [...document.body.querySelectorAll('[role="group"]')]
    expect(groups.map((g) => g.querySelector('.ui-combobox__group-label')?.textContent ?? null)).toEqual([
      null,
      'General',
      'Own',
    ])
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual([null, 'General', 'Own'])
    expect(items().map((el) => el.textContent?.trim())).toEqual(['Contact', 'Standard', 'Imprint', 'Landing'])
  })

  it('moves the active option through the groups in the displayed order', async () => {
    await mountOpen({
      options: [
        { value: 'a', label: 'Standard', group: 'General' },
        { value: 'c', label: 'Contact' },
      ],
    })
    expect(items()[0]?.textContent?.trim()).toBe('Contact')
    await press('ArrowDown')
    expect(items()[1]?.getAttribute('data-active')).toBe('true')
    await press('Enter')
  })
})

describe('KestrelUiCombobox multiple selection', () => {
  const services: FieldOption[] = [
    { value: 'consulting', label: 'Consulting' },
    { value: 'development', label: 'Development' },
    { value: 'support', label: 'Support' },
  ]
  const countText = () => document.body.querySelector('.ui-combobox__count')?.textContent
  const clearAll = () =>
    [...document.body.querySelectorAll('.ui-combobox__foot button')].find((b) => b.textContent?.includes('Clear all'))

  it('toggles records on and off, keeps the list open and reports the whole selection', async () => {
    const wrapper = await mountOpen({
      options: services,
      selected: [services[0]],
      modelValue: ['consulting'],
      multiple: true,
    })
    expect(document.body.querySelector('[role="listbox"]')?.getAttribute('aria-multiselectable')).toBe('true')
    items()[1]?.click()
    await vi.waitFor(() =>
      expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['consulting', 'development']]),
    )
    items()[0]?.click()
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['development']]))
    expect(document.body.querySelector('[role="listbox"]')).not.toBeNull()
  })

  it('draws a checkbox per option and fills it for the chosen records', async () => {
    await mountOpen({ options: services, selected: [services[1]], modelValue: ['development'], multiple: true })
    expect(document.body.querySelectorAll('.ui-combobox__box')).toHaveLength(3)
    expect(items().map((el) => el.querySelector('.ui-combobox__box svg') !== null)).toEqual([false, true, false])
  })

  it('counts the chosen records in the footer and clears them all', async () => {
    const wrapper = await mountOpen({
      options: services,
      selected: [services[0], services[1]],
      modelValue: ['consulting', 'development'],
      multiple: true,
    })
    expect(countText()).toBe('2 selected')
    const button = clearAll()
    if (!(button instanceof HTMLElement)) throw new Error('no clear-all button')
    button.click()
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[]]))
  })

  it('disables clearing all while nothing is chosen', async () => {
    await mountOpen({ options: services, modelValue: [], multiple: true })
    expect(countText()).toBe('0 selected')
    expect(clearAll()?.hasAttribute('disabled')).toBe(true)
  })

  it('shows no footer for a single selection', async () => {
    await mountOpen()
    expect(document.body.querySelector('.ui-combobox__foot')).toBeNull()
  })

  it('toggles the active option with Enter', async () => {
    const wrapper = await mountOpen({ options: services, modelValue: [], multiple: true })
    await press('ArrowDown')
    await press('Enter')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['development']])
  })
})

describe('KestrelUiCombobox active option', () => {
  const list = () => document.body.querySelector('.ui-combobox__list')

  it('marks the list as keyboard driven after an arrow key and not after the pointer moves', async () => {
    await mountOpen()
    expect(list()?.classList.contains('is-keyboard')).toBe(false)
    await press('ArrowDown')
    expect(list()?.classList.contains('is-keyboard')).toBe(true)
    items()[0]?.dispatchEvent(new Event('pointermove', { bubbles: true }))
    await nextTick()
    expect(list()?.classList.contains('is-keyboard')).toBe(false)
  })
})

describe('Combobox marked invalid', () => {
  it('marks only the control that takes the focus, so that a refused save can move the focus there', async () => {
    await mountBox({ invalid: true })

    const marked = document.body.querySelectorAll('[aria-invalid="true"]')
    expect(Array.from(marked).map((el) => el.getAttribute('role'))).toEqual(['combobox'])
  })
})

describe('Combobox chips that are moved by keyboard', () => {
  it('keeps the focus on the arrow of a chip that reached the end and never puts it on a remove button', async () => {
    const byId: Record<string, FieldOption> = { home, about }
    const follow = (value: string[]) => {
      void wrapper.setProps({ modelValue: value, selected: value.flatMap((id) => byId[id] ?? []) })
    }
    const wrapper: Awaited<ReturnType<typeof mountBox>> = await mountBox({
      selected: [home, about],
      modelValue: ['home', 'about'],
      multiple: true,
      'onUpdate:modelValue': follow,
    })
    const later = wrapper.findAll('.ui-combobox__chips li:first-child .ui-combobox__chip-move')[1]!
    expect(
      wrapper.findAll('.ui-combobox__chips li:last-child .ui-combobox__chip-move')[1]!.attributes('aria-disabled'),
    ).toBe('true')
    await later.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['about', 'home']])
    await nextTick()
    await nextTick()
    const reached = wrapper.findAll('.ui-combobox__chips li:last-child .ui-combobox__chip-move')[1]!
    expect(document.activeElement).toBe(reached.element)
    await reached.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toHaveLength(1)
  })
})
