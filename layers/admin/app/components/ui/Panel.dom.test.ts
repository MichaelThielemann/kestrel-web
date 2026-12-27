import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import Panel from './Panel.vue'

describe('KestrelUiPanel', () => {
  it('is a region named by its title, with the title as a level 2 heading in a 38 px head', async () => {
    const wrapper = await mountSuspended(Panel, {
      props: { title: 'Static delivery' },
      slots: { default: '<p>Body</p>' },
    })
    const heading = wrapper.get('h2')
    expect(heading.text()).toBe('Static delivery')
    expect(wrapper.get('section').attributes('aria-labelledby')).toBe(heading.attributes('id'))
    expect(wrapper.find('.ui-panel__head h2').exists()).toBe(true)
    expect(wrapper.get('.ui-panel__body').text()).toBe('Body')
  })

  it('puts the help behind an info button named after the panel, not into the page', async () => {
    const wrapper = await mountSuspended(Panel, {
      props: { title: 'Paths' },
      slots: { help: 'Recomputes every address.' },
    })
    const button = wrapper.get('.ui-panel__head button.ui-field-help')
    expect(button.attributes('aria-label')).toBe('Help for Paths')
    expect(wrapper.text()).not.toContain('Recomputes every address.')
  })

  it('shows no info button without help', async () => {
    const wrapper = await mountSuspended(Panel, { props: { title: 'Paths' } })
    expect(wrapper.find('.ui-field-help').exists()).toBe(false)
  })

  it('keeps status and actions in the head, after the title', async () => {
    const wrapper = await mountSuspended(Panel, {
      props: { title: 'Replication' },
      slots: {
        status: '<span class="pill">Replicating</span>',
        actions: '<button type="button">Snapshot now</button>',
      },
    })
    const aside = wrapper.get('.ui-panel__head .ui-panel__aside')
    expect(aside.get('.pill').text()).toBe('Replicating')
    expect(aside.get('button').text()).toBe('Snapshot now')
    expect(wrapper.find('.ui-panel__body').exists()).toBe(false)
  })

  it('marks a flush body, which carries a table to the panel edges', async () => {
    const wrapper = await mountSuspended(Panel, {
      props: { title: 'Users', flush: true },
      slots: { default: '<table />' },
    })
    expect(wrapper.get('.ui-panel__body').classes()).toContain('ui-panel__body--flush')
  })

  it('grows to the page when it fills', async () => {
    const wrapper = await mountSuspended(Panel, {
      props: { title: 'Users', fill: true },
      slots: { default: '<table />' },
    })
    expect(wrapper.get('section').classes()).toContain('ui-panel--fill')
  })
})
