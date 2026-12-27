import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import ProgressRow from './ProgressRow.vue'

class FakeResizeObserver {
  static all: FakeResizeObserver[] = []
  targets: Element[] = []
  disconnected = false
  constructor(private readonly callback: () => void) {
    FakeResizeObserver.all.push(this)
  }

  observe(target: Element) {
    this.targets.push(target)
  }

  disconnect() {
    this.disconnected = true
  }

  fire() {
    this.callback()
  }
}

function measure(element: Element, scrollWidth: number, clientWidth: number) {
  Object.defineProperty(element, 'scrollWidth', { value: scrollWidth, configurable: true })
  Object.defineProperty(element, 'clientWidth', { value: clientWidth, configurable: true })
}

describe('KestrelUiProgressRow', () => {
  it('shows the title, the meta text and a status with icon and text', async () => {
    const wrapper = await mountSuspended(ProgressRow, {
      props: {
        title: 'report-final.pdf',
        meta: '1.2 MB',
        status: { text: 'Done', icon: 'circle-check', tone: 'success' },
      },
    })

    expect(wrapper.get('.ui-progress-row__title').text()).toBe('report-final.pdf')
    expect(wrapper.get('.ui-progress-row__meta').text()).toBe('1.2 MB')
    const status = wrapper.get('.ui-progress-row__status')
    expect(status.text()).toBe('Done')
    expect(status.classes()).toContain('ui-progress-row__status--success')
    expect(status.find('svg[data-icon="circle-check"]').exists()).toBe(true)
  })

  it('takes a title drawn by its user and keeps it in its place', async () => {
    const wrapper = await mountSuspended(ProgressRow, {
      props: { title: 'A long title' },
      slots: { title: () => h('em', 'A long title') },
    })
    expect(wrapper.get('.ui-progress-row__title em').text()).toBe('A long title')
    wrapper.unmount()
  })

  it('renders a thin progress bar only when progress is given', async () => {
    const without = await mountSuspended(ProgressRow, { props: { title: 'a.png' } })
    const withBar = await mountSuspended(ProgressRow, {
      props: { title: 'a.png', progress: { value: 40, label: 'Uploading: a.png', valueText: '40 %' } },
    })

    expect(without.find('[role="progressbar"]').exists()).toBe(false)
    const bar = withBar.get('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBe('40')
    expect(bar.attributes('aria-label')).toBe('Uploading: a.png')
    expect(bar.classes()).toContain('ui-progress--sm')
  })

  it('shows the beating bird mark in place of the status icon while busy', async () => {
    const wrapper = await mountSuspended(ProgressRow, {
      props: { title: 'a.png', status: { text: 'Processing…', icon: 'clock', busy: true } },
    })

    expect(wrapper.find('.ui-progress-row__status .ui-mark--busy').exists()).toBe(true)
    expect(wrapper.find('.ui-progress-row__status svg[data-icon="clock"]').exists()).toBe(false)
  })

  it('shows a message line in the row tone without making it an alert', async () => {
    const wrapper = await mountSuspended(ProgressRow, {
      props: { title: 'a.png', message: 'No connection to the server', tone: 'danger' },
    })

    const message = wrapper.get('.ui-progress-row__message')
    expect(message.text()).toBe('No connection to the server')
    expect(wrapper.classes()).toContain('ui-progress-row--danger')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it.each([
    ['warning', 'warning'],
    ['danger', 'error'],
  ] as const)('draws a %s reason as a note line, its icon carrying the tone', async (tone, noteTone) => {
    const wrapper = await mountSuspended(ProgressRow, {
      props: { title: 'a.png', message: 'It could not be restored', tone },
    })

    const message = wrapper.get('.ui-progress-row__message')
    expect(message.classes()).toContain(`ui-note-line--${noteTone}`)
    expect(message.find('.ui-note-line__icon').exists()).toBe(true)
  })

  it('writes a reason without a tone as plain words', async () => {
    const wrapper = await mountSuspended(ProgressRow, { props: { title: 'a.png', message: 'Waiting for its turn' } })

    expect(wrapper.get('.ui-progress-row__message').find('.ui-note-line__icon').exists()).toBe(false)
  })

  it('renders the leading, status and actions slots', async () => {
    const wrapper = await mountSuspended(ProgressRow, {
      props: { title: 'a.png', status: { text: 'ignored' } },
      slots: {
        leading: () => h('img', { class: 'thumb', alt: '' }),
        status: () => h('span', { class: 'custom-status' }, 'Custom'),
        actions: () => h('button', { class: 'act' }, 'Retry'),
      },
    })

    expect(wrapper.find('.ui-progress-row__leading .thumb').exists()).toBe(true)
    expect(wrapper.get('.ui-progress-row__status').text()).toBe('Custom')
    expect(wrapper.find('.ui-progress-row__actions .act').exists()).toBe(true)
  })

  it('renders no empty leading or actions box without content', async () => {
    const wrapper = await mountSuspended(ProgressRow, { props: { title: 'a.png' } })

    expect(wrapper.find('.ui-progress-row__leading').exists()).toBe(false)
    expect(wrapper.find('.ui-progress-row__actions').exists()).toBe(false)
  })
})

describe('KestrelUiProgressRow title without hover', () => {
  afterEach(() => {
    FakeResizeObserver.all = []
    vi.unstubAllGlobals()
  })

  it('lets a truncated title take keyboard focus, so its tooltip can show the full name', async () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const wrapper = await mountSuspended(ProgressRow, { props: { title: 'panorama-of-the-old-town-at-sunset.jpg' } })
    const title = wrapper.get('.ui-progress-row__title')
    expect(title.attributes('tabindex')).toBeUndefined()

    measure(title.element, 400, 120)
    FakeResizeObserver.all.forEach((observer) => observer.fire())
    await nextTick()
    expect(title.attributes('tabindex')).toBe('0')

    measure(title.element, 120, 120)
    FakeResizeObserver.all.forEach((observer) => observer.fire())
    await nextTick()
    expect(title.attributes('tabindex')).toBeUndefined()
  })

  it('stops watching the title size when it unmounts', async () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const wrapper = await mountSuspended(ProgressRow, { props: { title: 'a.png' } })
    const observers = FakeResizeObserver.all.filter((observer) =>
      observer.targets.includes(wrapper.get('.ui-progress-row__title').element),
    )
    expect(observers).toHaveLength(1)

    wrapper.unmount()
    expect(observers[0]?.disconnected).toBe(true)
  })

  it('renders the details slot below the message and marks a truncating row', async () => {
    const wrapper = await mountSuspended(ProgressRow, {
      props: { title: 'a.png', message: 'Still in use', truncate: true },
      slots: { details: () => h('span', { class: 'extra' }, 'Used on') },
    })

    expect(wrapper.get('.ui-progress-row__below .ui-progress-row__details .extra').text()).toBe('Used on')
    expect(wrapper.classes()).toContain('ui-progress-row--truncate')
  })

  it.each(['warning', 'danger'] as const)(
    'writes a %s reason as plain words where the status already carries the icon',
    async (tone) => {
      const wrapper = await mountSuspended(ProgressRow, {
        props: {
          title: 'a.png',
          message: 'It could not be restored',
          tone,
          status: { text: 'Not restored', icon: 'triangle-alert' },
        },
      })

      expect(wrapper.get('.ui-progress-row__message').classes()).not.toContain('ui-note-line')
      expect(wrapper.get('.ui-progress-row__message').find('.ui-icon').exists()).toBe(false)
    },
  )

  it('counts a status given by the slot as a status', async () => {
    const wrapper = await mountSuspended(ProgressRow, {
      props: { title: 'a.png', message: 'No connection', tone: 'danger' },
      slots: { status: () => h('span', 'Failed') },
    })

    expect(wrapper.get('.ui-progress-row__message').classes()).not.toContain('ui-note-line')
  })
})

describe('KestrelUiProgressRow with the text of the server', () => {
  it('names the disclosure after the row', async () => {
    const message = { message: 'Unknown cause.', technical: [{ text: 'boom', server: true }] }
    const wrapper = await mountSuspended(ProgressRow, { props: { title: 'Foto-0.png', message } })
    expect(wrapper.get('summary').attributes('aria-label')).toContain('Foto-0.png')
  })
})
