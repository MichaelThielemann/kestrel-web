import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { FieldOption } from '../../utils/field-component'
import Combobox from './Combobox.vue'

const home: FieldOption = { value: 'home', label: 'Startseite' }
const about: FieldOption = { value: 'about', label: 'Über uns', hint: 'Entwurf' }
const options: FieldOption[] = [home, { value: 'news', label: 'News' }, about, { value: 'imprint', label: 'Impressum' }]

async function mountOpen(props: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(Combobox, {
    props: { options, selected: [], modelValue: null, ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  const input = wrapper.get('input')
  await input.trigger('focus')
  await input.trigger('click')
  await vi.waitFor(() => expect(document.body.querySelectorAll('[role="option"]').length).toBeGreaterThan(0))
  return wrapper
}

const items = () => [...document.body.querySelectorAll<HTMLElement>('[role="option"]')]

describe('KestrelUiCombobox hints', () => {
  it('shows the hint as a badge right behind the label of the option', async () => {
    await mountOpen()

    const item = items().find((el) => el.textContent?.includes('Über uns'))
    const badge = item?.querySelector('.ui-badge')
    expect(badge?.textContent).toBe('Entwurf')
    expect(badge?.getAttribute('data-variant')).toBe('muted')
    expect(badge?.previousElementSibling?.textContent).toBe('Über uns')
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

  it('shows the hint of the chosen record next to the input and describes the input with it', async () => {
    const wrapper = await mountSuspended(Combobox, {
      props: { options, selected: [about], modelValue: 'about', inputId: 'picker', describedby: 'picker-help' },
    })
    onTestFinished(() => wrapper.unmount())

    const badge = wrapper.get('.ui-combobox__anchor .ui-badge')
    expect(badge.text()).toBe('Entwurf')
    const describedby = wrapper.get('input').attributes('aria-describedby')?.split(' ')
    expect(describedby).toEqual(['picker-help', badge.attributes('id')])
  })

  it('focuses the input when the hint of the chosen record is clicked', async () => {
    const wrapper = await mountSuspended(Combobox, {
      props: { options, selected: [about], modelValue: 'about' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    await wrapper.get('.ui-combobox__hint').trigger('click')

    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('input').element))
  })

  it('hides the hint of the chosen record while another search term is typed', async () => {
    const wrapper = await mountSuspended(Combobox, {
      props: { options, selected: [about], modelValue: 'about', describedby: 'picker-help' },
    })
    onTestFinished(() => wrapper.unmount())

    await wrapper.get('input').setValue('Imp')

    expect(wrapper.find('.ui-combobox__anchor .ui-badge').exists()).toBe(false)
    expect(wrapper.get('input').attributes('aria-describedby')).toBe('picker-help')

    await wrapper.get('input').setValue('Über uns')

    expect(wrapper.get('.ui-combobox__anchor .ui-badge').text()).toBe('Entwurf')
  })

  it('shows the hint again after the chosen record is picked again from the list', async () => {
    const wrapper = await mountOpen({ selected: [about], modelValue: 'about' })

    await wrapper.get('input').setValue('Imp')
    expect(wrapper.find('.ui-combobox__anchor .ui-badge').exists()).toBe(false)
    await wrapper.setProps({ options: [about] })
    await vi.waitFor(() => expect(items()).toHaveLength(1))
    items()[0]?.click()

    await vi.waitFor(() => expect(wrapper.get('.ui-combobox__anchor .ui-badge').text()).toBe('Entwurf'))
  })

  it('leaves the input description alone when the chosen record has no hint', async () => {
    const wrapper = await mountSuspended(Combobox, {
      props: { options, selected: [home], modelValue: 'home', describedby: 'picker-help' },
    })
    onTestFinished(() => wrapper.unmount())

    expect(wrapper.find('.ui-combobox__anchor .ui-badge').exists()).toBe(false)
    expect(wrapper.get('input').attributes('aria-describedby')).toBe('picker-help')
  })

  it('shows the hint on the chips of a multiple selection', async () => {
    const wrapper = await mountSuspended(Combobox, {
      props: { options, selected: [home, about], modelValue: ['home', 'about'], multiple: true },
    })
    onTestFinished(() => wrapper.unmount())

    const chips = wrapper.findAll('.ui-combobox__chip')
    expect(chips[0]?.find('.ui-badge').exists()).toBe(false)
    expect(chips[1]?.get('.ui-badge').text()).toBe('Entwurf')
  })
})

describe('KestrelUiCombobox load failure', () => {
  async function mountEmpty(props: Record<string, unknown>) {
    const wrapper = await mountSuspended(Combobox, {
      props: { options: [], selected: [], modelValue: null, ...props },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const input = wrapper.get('input')
    await input.trigger('focus')
    await input.trigger('click')
    return wrapper
  }

  const notes = () => [...document.body.querySelectorAll('.ui-combobox__note')].map((el) => el.textContent)

  it('shows the failure line instead of "No results" in the open list', async () => {
    await mountEmpty({ loadFailed: true })

    await vi.waitFor(() => expect(notes()).toEqual(['Could not load options']))
  })

  it('keeps the failure visible and described on the closed field and announces it', async () => {
    const wrapper = await mountSuspended(Combobox, {
      props: { options: [], selected: [], modelValue: null, loadFailed: true, describedby: 'picker-help' },
    })
    onTestFinished(() => wrapper.unmount())

    const error = wrapper.get('.ui-combobox__error')
    expect(error.text()).toBe('Could not load options')
    expect(wrapper.get('input').attributes('aria-describedby')).toBe(`picker-help ${error.attributes('id')}`)
    expect(wrapper.get('.ui-combobox__live').text()).toBe('Could not load options')
  })

  it('shows no failure line without a failure', async () => {
    const wrapper = await mountSuspended(Combobox, { props: { options, selected: [], modelValue: null } })
    onTestFinished(() => wrapper.unmount())

    expect(wrapper.find('.ui-combobox__error').exists()).toBe(false)
  })

  it('shows "No results" for an empty list without a failure', async () => {
    await mountEmpty({})

    await vi.waitFor(() => expect(notes()).toEqual(['No results']))
  })
})

describe('KestrelUiCombobox placeholder labels', () => {
  it('shows a stand-in label of the chosen record in a muted tone', async () => {
    const wrapper = await mountSuspended(Combobox, {
      props: { options: [], selected: [{ value: 'x', label: 'Entry not found', placeholder: true }], modelValue: 'x' },
    })
    onTestFinished(() => wrapper.unmount())

    expect(wrapper.get('input').classes()).toContain('ui-combobox__input--placeholder')
  })

  it('leaves a real title in the normal tone', async () => {
    const wrapper = await mountSuspended(Combobox, { props: { options, selected: [home], modelValue: 'home' } })
    onTestFinished(() => wrapper.unmount())

    expect(wrapper.get('input').classes()).not.toContain('ui-combobox__input--placeholder')
  })

  it('mutes the stand-in chip of a multiple selection only', async () => {
    const wrapper = await mountSuspended(Combobox, {
      props: { options, selected: [home, { value: 'x', label: 'Loading…', placeholder: true }], modelValue: ['home', 'x'], multiple: true },
    })
    onTestFinished(() => wrapper.unmount())

    const chips = wrapper.findAll('.ui-combobox__chip')
    expect(chips[0]?.find('.ui-combobox__placeholder').exists()).toBe(false)
    expect(chips[1]?.find('.ui-combobox__placeholder').exists()).toBe(true)
  })
})

describe('KestrelUiCombobox warning', () => {
  it('marks the field frame with data-warning while warning is set', async () => {
    const wrapper = await mountSuspended(Combobox, { props: { options, selected: [], modelValue: null, warning: true } })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('.ui-combobox__anchor').attributes('data-warning')).toBe('true')
  })
})

describe('KestrelUiCombobox clear button', () => {
  async function mountClosed(props: Record<string, unknown>) {
    const wrapper = await mountSuspended(Combobox, { props: { options, selected: [], modelValue: null, ...props }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    return wrapper
  }
  const clear = (wrapper: Awaited<ReturnType<typeof mountClosed>>) => wrapper.findAll('button').filter((b) => b.attributes('aria-label') === 'Clear')

  it('offers to clear a chosen record', async () => {
    const wrapper = await mountClosed({ modelValue: 'home', selected: [home] })
    expect(clear(wrapper)).toHaveLength(1)
  })

  it('offers no clear button while nothing is chosen', async () => {
    const wrapper = await mountClosed({ modelValue: null })
    expect(clear(wrapper)).toHaveLength(0)
  })

  it('offers no clear button on a disabled field', async () => {
    const wrapper = await mountClosed({ modelValue: 'home', selected: [home], disabled: true })
    expect(clear(wrapper)).toHaveLength(0)
  })
})
