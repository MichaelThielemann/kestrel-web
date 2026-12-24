import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import PresenceNotice from './PresenceNotice.vue'

const one = (name: string) => en['presence.notice_one'].replace('{names}', name)
const many = (names: string) => en['presence.notice_other'].replace('{names}', names)

async function mount(names: string[] = []) {
  const wrapper = await mountSuspended(PresenceNotice, { props: { names }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

const notice = (wrapper: Awaited<ReturnType<typeof mount>>) => wrapper.find('.ui-alert')
const spoken = (wrapper: Awaited<ReturnType<typeof mount>>) => wrapper.get('[role="status"]').text()
const close = (wrapper: Awaited<ReturnType<typeof mount>>) => wrapper.get(`button[aria-label="${en['common.close']}"]`).trigger('click')

describe('PresenceNotice', () => {
  it('says nothing while nobody else is there, with the live region waiting', async () => {
    const wrapper = await mount()

    expect(notice(wrapper).exists()).toBe(false)
    expect(spoken(wrapper)).toBe('')
  })

  it('tells, politely, who else has the entry open, on opening', async () => {
    const wrapper = await mount(['Ada Lovelace'])
    await nextTick()

    expect(notice(wrapper).text()).toContain(one('Ada Lovelace'))
    expect(notice(wrapper).attributes('role')).toBe('note')
    expect(spoken(wrapper)).toBe(one('Ada Lovelace'))
  })

  it('tells about somebody who comes later', async () => {
    const wrapper = await mount()

    await wrapper.setProps({ names: ['Ada Lovelace', 'Grace Hopper'] })

    expect(notice(wrapper).text()).toContain(many('Ada Lovelace and Grace Hopper'))
  })

  it('stays closed for the people it has told about, also when they leave and return', async () => {
    const wrapper = await mount(['Ada Lovelace'])

    await close(wrapper)
    expect(notice(wrapper).exists()).toBe(false)

    await wrapper.setProps({ names: [] })
    await wrapper.setProps({ names: ['Ada Lovelace'] })

    expect(notice(wrapper).exists()).toBe(false)
  })

  it('has told a person once the notice showed them, closed or not', async () => {
    const wrapper = await mount(['Ada Lovelace'])

    await wrapper.setProps({ names: [] })
    await wrapper.setProps({ names: ['Ada Lovelace'] })

    expect(notice(wrapper).exists()).toBe(false)
  })

  it('tells about a second person of the same name', async () => {
    const wrapper = await mount(['Ada Lovelace'])
    await close(wrapper)

    await wrapper.setProps({ names: ['Ada Lovelace', 'Ada Lovelace'] })

    expect(notice(wrapper).text()).toContain(one('Ada Lovelace'))
  })

  it('is information, not a warning', async () => {
    const wrapper = await mount(['Ada Lovelace'])

    expect(notice(wrapper).classes()).toContain('ui-alert--info')
  })

  it('leaves the focus on the next control of the form once closed', async () => {
    const Host = defineComponent({
      render: () => h('form', [h('button', { type: 'button', id: 'before' }), h(PresenceNotice, { names: ['Ada Lovelace'] }), h('input', { id: 'gone', disabled: true }), h('input', { id: 'title' })]),
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    const button = wrapper.get<HTMLButtonElement>(`button[aria-label="${en['common.close']}"]`)
    button.element.focus()

    await button.trigger('click')
    await nextTick()

    expect(document.activeElement?.id).toBe('title')
  })

  it('comes back for somebody new, naming only that person', async () => {
    const wrapper = await mount(['Ada Lovelace'])
    await close(wrapper)

    await wrapper.setProps({ names: ['Ada Lovelace', 'Grace Hopper'] })

    expect(notice(wrapper).text()).toContain(one('Grace Hopper'))
    expect(notice(wrapper).text()).not.toContain('Ada Lovelace')
    expect(spoken(wrapper)).toBe(one('Grace Hopper'))
  })

  it('goes when the person leaves', async () => {
    const wrapper = await mount(['Ada Lovelace'])

    await wrapper.setProps({ names: [] })

    expect(notice(wrapper).exists()).toBe(false)
  })
})
