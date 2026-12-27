import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { de } from '#kestrel-admin/i18n/de'
import { en } from '#kestrel-admin/i18n/en'
import manifestFixture from '../utils/__fixtures__/insights-manifest.json'
import { CONNECTION_DASHES } from '../utils/insights-connections'
import InsightsGraph from './InsightsGraph.vue'
import InsightsGraphPanel from './InsightsGraphPanel.vue'

const manifest = boundaryCast<InsightsManifest>(manifestFixture, 'json')

function stubMatchMedia(matches: boolean) {
  const base: MediaQueryList = {
    matches,
    media: '',
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }
  window.matchMedia = (media: string) => ({ ...base, media })
}

async function mountGraph(phone = false) {
  stubMatchMedia(phone)
  const wrapper = await mountSuspended(InsightsGraph, { props: { manifest }, attachTo: document.body })
  await nextTick()
  return wrapper
}

function pill(wrapper: Awaited<ReturnType<typeof mountGraph>>, label: string) {
  const item = wrapper.findAll('.ui-btngroup__item').find((i) => i.text() === label)
  if (!item) throw new Error(`no button ${label}`)
  return item
}

describe('InsightsGraph', () => {
  it('shows the graph with its toolbar and the detail panel on a wide viewport, the list staying in the markup for the breakpoint', async () => {
    const wrapper = await mountGraph()

    expect(wrapper.find('.insights-graph__body').exists()).toBe(true)
    expect(wrapper.find('.insights-graph-panel').exists()).toBe(true)
    expect(wrapper.find('.insights-graph__alt').exists()).toBe(true)
    expect(wrapper.get('.insights-graph__alt').classes()).not.toContain('insights-graph__alt--shown')
    wrapper.unmount()
  })

  it('removes the interactive graph once JS detects a phone viewport and offers the list only', async () => {
    const wrapper = await mountGraph(true)

    expect(wrapper.find('.insights-graph__body').exists()).toBe(false)
    expect(wrapper.find('.insights-graph__alt').exists()).toBe(true)
    expect(
      wrapper.find('.insights-graph-toolbar [aria-label="' + en['insights.graph.show.label'] + '"]').exists(),
    ).toBe(true)
    expect(wrapper.find('.insights-graph-toolbar__zoom').exists()).toBe(false)
    expect(wrapper.text()).toContain(en['insights.graph.phoneHint'])
    wrapper.unmount()
  })

  it('switches between the graph and the list, which holds the same modules grouped by level', async () => {
    const wrapper = await mountGraph()
    await pill(wrapper, en['insights.graph.viewList']).trigger('click')

    expect(wrapper.find('.insights-graph__body').exists()).toBe(false)
    expect(wrapper.get('.insights-graph__alt').classes()).toContain('insights-graph__alt--shown')
    const headings = wrapper.findAll('.insights-graph-text__heading').map((h) => h.text())
    expect(headings).toHaveLength(2)
    expect(headings[0]).toContain('Level 1')
    expect(headings[1]).toContain('Level 2')
    expect(wrapper.get('.insights-graph-text').text()).toContain('authn/multi')
    expect(wrapper.get('.insights-graph-text').text()).toContain(
      `${en['insights.graph.incoming']}: ${en['insights.graph.noEdges']}`,
    )

    await pill(wrapper, en['insights.graph.viewGraph']).trigger('click')
    expect(wrapper.find('.insights-graph__body').exists()).toBe(true)
    wrapper.unmount()
  })

  it('shows the connections of a family only while it is switched on', async () => {
    const wrapper = await mountGraph()
    await pill(wrapper, en['insights.graph.viewList']).trigger('click')
    expect(wrapper.get('.insights-graph-text').text()).toContain('persistence@2')
    expect(wrapper.get('.insights-graph-text').text()).not.toContain('auth.loggedIn')

    await pill(wrapper, en['insights.graph.show.events']).trigger('click')
    expect(wrapper.get('.insights-graph-text').text()).toContain('auth.loggedIn')
    wrapper.unmount()
  })

  it('draws the line of each family of connections on its switch, with no legend under the graph', async () => {
    const wrapper = await mountGraph()
    const group = wrapper.get(`[aria-label="${en['insights.graph.show.label']}"]`)

    expect(group.classes()).toContain('ui-btngroup')
    expect(group.classes()).not.toContain('ui-btngroup--pills')
    const lines = group.findAll('.ui-btngroup__item').map((item) => item.get('svg.insights-graph-toolbar__line'))
    expect(lines.map((line) => line.attributes('data-kind'))).toEqual(['contracts', 'events', 'pipelines', 'triggers'])
    expect(lines.every((line) => line.attributes('aria-hidden') === 'true')).toBe(true)
    expect(lines.map((line) => line.get('path').attributes('stroke-dasharray'))).toEqual([
      undefined,
      CONNECTION_DASHES.event,
      CONNECTION_DASHES.pipeline,
      CONNECTION_DASHES.trigger,
    ])
    expect(wrapper.find('.insights-graph__legend').exists()).toBe(false)
    wrapper.unmount()
  })

  it('searches the modules by name, counts the hits and lists only them', async () => {
    const wrapper = await mountGraph()
    const input = wrapper.get('.insights-graph-toolbar input')
    expect(input.attributes('aria-label')).toBe(en['insights.graph.searchLabel'])

    await input.setValue('authn')
    expect(wrapper.get('.insights-graph-toolbar [role="status"]').text()).toBe('1 match')
    await pill(wrapper, en['insights.graph.viewList']).trigger('click')
    expect(wrapper.findAll('.insights-graph-text__item')).toHaveLength(1)

    await input.setValue('zzz')
    expect(wrapper.get('.insights-graph-toolbar [role="status"]').text()).toBe(en['insights.graph.noMatch'])
    expect(wrapper.findAll('.insights-graph-text__item')).toHaveLength(0)
    wrapper.unmount()
  })

  it('names the info button and keeps its text behind it', async () => {
    const wrapper = await mountGraph()

    expect(wrapper.get('.insights-graph-toolbar .ui-field-help').attributes('aria-label')).toBe(
      `Help for ${en['insights.tabs.graph']}`,
    )
    expect(wrapper.text()).not.toContain(en['insights.graph.help'])
    wrapper.unmount()
  })

  it('shows a selected module in the panel and follows a connection to the next module', async () => {
    const wrapper = await mountGraph()
    const panel = wrapper.getComponent(InsightsGraphPanel)
    expect(panel.text()).toContain(en['insights.graph.selectHint'])

    const input = wrapper.get('.insights-graph-toolbar input')
    await input.setValue('authn')
    await input.trigger('keydown.enter')
    await flushPromises()
    expect(panel.get('.ui-panel__head h2').text()).toBe('authn/multi')
    expect(panel.get('.ui-panel__head .ui-badge').text()).not.toBe('')
    expect(panel.findAll('.ui-panel__body h3').map((heading) => heading.text())).toEqual([
      en['insights.graph.panel.uses'],
      en['insights.graph.panel.usedBy'],
      en['insights.graph.panel.sends'],
      en['insights.graph.panel.receives'],
      en['insights.graph.panel.contracts'],
    ])
    const uses = panel.findAll('.insights-graph-panel__link').map((l) => l.text())
    expect(uses).toContain('persistence/sqlite')

    await panel
      .findAll('.insights-graph-panel__link')
      .find((l) => l.text() === 'persistence/sqlite')!
      .trigger('click')
    await flushPromises()
    expect(panel.get('.ui-panel__head h2').text()).toBe('persistence/sqlite')
    wrapper.unmount()
  })

  it('keeps the connection filter on the phone, so the list can show pipelines and triggers', async () => {
    const wrapper = await mountGraph(true)

    expect(wrapper.get('.insights-graph-text').text()).not.toContain('Trigger')
    await pill(wrapper, en['insights.graph.show.pipelines']).trigger('click')
    expect(wrapper.get('.insights-graph-text').text()).toContain('→')
    wrapper.unmount()
  })

  it('opens the fullscreen view as a modal dialog, leaves it on Escape and returns the focus to the button', async () => {
    const wrapper = await mountGraph()
    const button = wrapper.get(`[aria-label="${en['insights.graph.fullscreen']}"]`)
    if (button.element instanceof HTMLElement) button.element.focus()
    await button.trigger('click')
    await flushPromises()

    const root = wrapper.get('.insights-graph')
    expect(root.attributes('role')).toBe('dialog')
    expect(root.attributes('aria-modal')).toBe('true')
    expect(root.attributes('aria-label')).toBe(en['insights.graph.fullscreenLabel'])
    expect(de['insights.graph.fullscreenLabel']).toBe('Modulgraph, Vollbild')

    await root.trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(wrapper.get('.insights-graph').attributes('role')).toBeUndefined()
    expect(document.activeElement).toBe(button.element)
    wrapper.unmount()
  })

  it('announces a selection in a short status and keeps the zoom and the panel out of live regions', async () => {
    const wrapper = await mountGraph()
    const input = wrapper.get('.insights-graph-toolbar input')
    await input.setValue('authn')
    await input.trigger('keydown.enter')
    await flushPromises()

    expect(wrapper.get('.insights-graph__sr').text()).toBe('authn/multi selected')
    expect(wrapper.find('.insights-graph-panel[aria-live]').exists()).toBe(false)
    expect(wrapper.find('.insights-graph-toolbar__percent[aria-live]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('names the pipeline an event starts in the panel of the module that begins it', async () => {
    const wrapper = await mountGraph()
    const input = wrapper.get('.insights-graph-toolbar input')
    await input.setValue('persistence/sqlite')
    await input.trigger('keydown.enter')
    await flushPromises()

    expect(wrapper.get('.insights-graph-panel__events').text()).toBe('auth.loggedIn starts pipeline auditAuth')
    wrapper.unmount()
  })

  it('shows an empty state instead of a canvas when there is no module', async () => {
    stubMatchMedia(false)
    const wrapper = await mountSuspended(InsightsGraph, {
      props: { manifest: { ...manifest, modules: [], pipelines: [] } },
      attachTo: document.body,
    })

    expect(wrapper.text()).toContain(en['insights.graph.empty'])
    expect(wrapper.find('.insights-graph__canvas').exists()).toBe(false)
    wrapper.unmount()
  })
})
