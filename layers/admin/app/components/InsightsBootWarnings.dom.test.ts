import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InsightsBootWarning } from '#kestrel-admin/types/api'
import { en } from '../i18n/en'
import { holdSystemManager } from '../utils/reason-text'
import { boundaryCast } from '#kestrel/cast'
import InsightsBootWarnings from './InsightsBootWarnings.vue'

describe('InsightsBootWarnings', () => {
  beforeEach(() => holdSystemManager(true))
  afterEach(() => holdSystemManager(false))

  it('tells an account that may not manage the system how many there are and whom to ask, without the texts', async () => {
    holdSystemManager(false)
    const warnings: InsightsBootWarning[] = [
      { code: 'unemitted-event', message: 'no pipeline emits it', hint: 'set `store.path`' },
    ]
    const wrapper = await mountSuspended(InsightsBootWarnings, { props: { warnings } })

    expect(wrapper.text()).toContain('1')
    expect(wrapper.text()).toMatch(/administrator/i)
    expect(wrapper.text()).not.toContain('no pipeline emits it')
    expect(wrapper.text()).not.toContain('store.path')
    expect(wrapper.find('details').exists()).toBe(false)
  })

  it('shows a condition that is no fault as a note behind the warnings, and to nobody who could not act on it', async () => {
    const note = boundaryCast<InsightsBootWarning>(
      { code: 'module-warning', message: 'worth knowing', module: 'authz/roles', note: true },
      'json',
    )
    const fault: InsightsBootWarning = { code: 'unemitted-event', message: 'no pipeline emits it' }
    const both = await mountSuspended(InsightsBootWarnings, { props: { warnings: [note, fault] } })
    expect(both.get('.insights-warnings__summary-label').text()).toBe('1 boot warning · 1 boot note')
    expect(both.findAll('.insights-warnings__message').map((item) => item.text())).toEqual([
      'no pipeline emits it',
      'worth knowing',
    ])
    expect(both.findAll('li').map((item) => item.text().includes(en['insights.bootWarnings.noteHint']))).toEqual([
      false,
      true,
    ])
    expect(both.findAll('.insights-badge').map((badge) => badge.text())).toEqual([
      'unemitted-event',
      en['insights.bootWarnings.note'],
    ])
    expect(both.text()).not.toContain('module-warning')
    expect(both.findAll('dt').map((term) => term.text())).toEqual(['Module'])
    const alone = await mountSuspended(InsightsBootWarnings, { props: { warnings: [note] } })
    expect(alone.get('.insights-warnings').classes()).toContain('insights-warnings--notes')
    expect(alone.text()).not.toContain(en['insights.bootWarnings.hint'])
    holdSystemManager(false)
    const reader = await mountSuspended(InsightsBootWarnings, { props: { warnings: [note] } })
    expect(reader.text()).toBe('')
  })

  it('renders nothing for an empty list', async () => {
    const wrapper = await mountSuspended(InsightsBootWarnings, { props: { warnings: [] } })
    expect(wrapper.find('details').exists()).toBe(false)
  })

  it('renders a warning of a known code with its translated field labels', async () => {
    const warnings: InsightsBootWarning[] = [
      { code: 'unemitted-event', message: 'no pipeline emits it', pipeline: 'onBoom', event: 'probe.happened' },
    ]
    const wrapper = await mountSuspended(InsightsBootWarnings, { props: { warnings } })
    expect(wrapper.text()).toContain('unemitted-event')
    expect(wrapper.text()).toContain('no pipeline emits it')
    expect(wrapper.text()).toContain('Pipeline')
    expect(wrapper.text()).toContain('onBoom')
  })

  it('labels the module and the check of a warning', async () => {
    const warnings: InsightsBootWarning[] = [
      { code: 'module-warning', message: 'm', module: 'site/default', check: 'routes' },
    ]
    const wrapper = await mountSuspended(InsightsBootWarnings, { props: { warnings } })
    expect(wrapper.findAll('dt').map((term) => term.text())).toEqual(['Module', 'Check'])
  })

  it('gives two warnings of one check keys of their own', async () => {
    const complaints = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const media = (message: string): InsightsBootWarning => ({
      code: 'host-warning',
      check: 'preset/media-accept-legacy',
      message,
    })
    const other = (check: string): InsightsBootWarning => ({ code: 'host-warning', check, message: check })
    const wrapper = await mountSuspended(InsightsBootWarnings, {
      props: { warnings: [other('first'), media('a'), media('b'), other('last')] },
    })
    await wrapper.setProps({ warnings: [other('last'), media('a'), media('b'), other('first')] })

    expect(wrapper.findAll('.insights-warnings__message').map((item) => item.text())).toEqual([
      'last',
      'a',
      'b',
      'first',
    ])
    expect(complaints.mock.calls.filter(([text]) => String(text).includes('Duplicate keys'))).toEqual([])
    complaints.mockRestore()
  })

  it('renders a warning of an unknown code with its message and raw field labels', async () => {
    const warnings: InsightsBootWarning[] = [
      { code: 'some-future-code', message: 'a new kind of warning', widget: 'thing' },
    ]
    const wrapper = await mountSuspended(InsightsBootWarnings, { props: { warnings } })
    expect(wrapper.text()).toContain('some-future-code')
    expect(wrapper.text()).toContain('a new kind of warning')
    expect(wrapper.text()).toContain('widget')
    expect(wrapper.text()).toContain('thing')
  })

  it('shows the hint as the fix of the warning, not as a field', async () => {
    const warnings: InsightsBootWarning[] = [
      { code: 'some-code', message: 'something is off', hint: 'set `store.path`' },
    ]
    const wrapper = await mountSuspended(InsightsBootWarnings, { props: { warnings } })

    expect(wrapper.get('.fix-line').text()).toBe('Fix: set store.path')
    expect(wrapper.find('dt').exists()).toBe(false)
    expect(wrapper.get('.fix-line [lang="en"]').text()).toBe('set store.path')
    expect(wrapper.get('.insights-warnings__message').attributes('lang')).toBe('en')
  })

  it('is folded until asked for, and scrolls its warnings in a region the keyboard reaches', async () => {
    const wrapper = await mountSuspended(InsightsBootWarnings, { props: { warnings: [{ code: 'x', message: 'y' }] } })

    expect(wrapper.get('details').attributes('open')).toBeUndefined()
    const region = wrapper.get('[role="region"]')
    expect(region.attributes('tabindex')).toBe('0')
    expect(region.attributes('aria-label')).toBe('1 boot warning')
  })

  it('counts one warning in the singular and several in the plural', async () => {
    const one: InsightsBootWarning[] = [{ code: 'unemitted-event', message: 'a' }]
    const single = await mountSuspended(InsightsBootWarnings, { props: { warnings: one } })
    expect(single.get('.insights-warnings__summary-label').text()).toBe('1 boot warning')
    single.unmount()

    const many = await mountSuspended(InsightsBootWarnings, { props: { warnings: [...one, ...one] } })
    expect(many.get('.insights-warnings__summary-label').text()).toBe('2 boot warnings')
  })
})
