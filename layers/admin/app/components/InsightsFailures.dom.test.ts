import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it } from 'vitest'
import type { InsightsRecentFailure } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import InsightsFailures from './InsightsFailures.vue'
import { holdSystemManager } from '../utils/reason-text'

const failures: InsightsRecentFailure[] = [
  {
    at: 1757603500000,
    runId: 'r-2',
    pipeline: 'login',
    trigger: { kind: 'http', name: 'POST /login' },
    status: 401,
    ms: 41,
    code: 'UNAUTHENTICATED',
    step: 'authn.login',
    message: 'invalid credentials',
  },
  {
    at: 1757603300000,
    runId: 'r-1',
    pipeline: 'listPages',
    trigger: { kind: 'cron', name: '0 3 * * *' },
    status: 429,
    ms: 1,
  },
]

beforeEach(() => holdSystemManager(true))

describe('InsightsFailures', () => {
  it('lists every failure with its code, step, message and run id', async () => {
    const wrapper = await mountSuspended(InsightsFailures, { props: { failures } })

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(2)

    const cells = rows[0]!.findAll('td')
    expect(cells[1]!.text()).toBe('login')
    expect(cells[2]!.text()).toBe('http POST /login')
    expect(cells[2]!.attributes('title')).toBeUndefined()
    expect(cells[3]!.text()).toBe('401')
    expect(cells[3]!.attributes('data-numeric')).toBeDefined()
    expect(wrapper.findAll('thead th').map((head) => head.attributes('data-numeric') !== undefined)).toEqual([
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      false,
    ])
    expect(cells[0]!.get('time').attributes('tabindex')).toBe('0')
    expect(cells[4]!.text()).toBe('UNAUTHENTICATED')
    expect(cells[5]!.text()).toBe('authn.login')
    expect(cells[6]!.text()).toContain(en['reason.request.unauthenticated'])
    expect(cells[6]!.get('details summary').text()).toBe(en['reason.serverMessage'])
    expect(cells[6]!.get('details code').text()).toBe('invalid credentials')
    expect(cells[7]!.text()).toBe('r-2')
  })

  it('writes an em dash where the run carried no code, step or message', async () => {
    const wrapper = await mountSuspended(InsightsFailures, { props: { failures } })

    const cells = wrapper.findAll('tbody tr')[1]!.findAll('td')
    expect(cells[5]!.text()).toBe('—no value')
    expect(cells[6]!.text()).toBe(en['reason.request.tooMany'])
  })

  it('renders the empty state when the backend reports no failure', async () => {
    const wrapper = await mountSuspended(InsightsFailures, { props: { failures: [] } })

    expect(wrapper.find('table').exists()).toBe(false)
    expect(wrapper.get('.ui-empty').text()).toContain(en['insights.noFailures'])
  })

  it('words the reason of a failure above the text of the server', async () => {
    const wrapper = await mountSuspended(InsightsFailures, {
      props: { failures: [{ ...failures[0]!, step: 'blobstore.put', reason: 'storage-full', message: 'put failed' }] },
    })

    const cell = wrapper.findAll('tbody tr td')[6]!
    expect(cell.text()).toContain(en['reason.storage.storage-full'])
    expect(cell.get('details code').text()).toBe('put failed')
    expect(cell.get('details code').attributes('lang')).toBe('en')
  })

  it('shows who may not manage the system the reason and whom to ask, never the text of the server', async () => {
    holdSystemManager(false)
    const wrapper = await mountSuspended(InsightsFailures, {
      props: {
        failures: [
          { ...failures[0]!, step: 'blobstore.put', reason: 'storage-full', message: 'put failed' },
          { ...failures[0]!, runId: 'r2', message: 'secret text' },
        ],
      },
    })

    const cells = wrapper.findAll('tbody tr').map((row) => row.findAll('td')[6]!)
    expect(cells[0]!.text()).toContain(en['reason.storage.storage-full'])
    expect(cells[0]!.text()).toContain(en['reason.askAdministrator'])
    expect(cells[1]!.text()).toBe(en['reason.request.unauthenticated'])
    expect(wrapper.text()).not.toContain('secret text')
    expect(wrapper.find('details').exists()).toBe(false)
    holdSystemManager(true)
  })

  it('holds cause, fix and server message in one box, which a card lays beside its label', async () => {
    const wrapper = await mountSuspended(InsightsFailures, {
      props: { failures: [{ ...failures[0]!, step: 'blobstore.put', reason: 'storage-full', message: 'put failed' }] },
    })

    const cell = wrapper.findAll('tbody tr td')[6]!
    expect(cell.element.children).toHaveLength(1)
  })
})
