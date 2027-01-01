import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import type { TransitionView } from '../utils/workflow-transitions'
import RecordHeaderActions from './RecordHeaderActions.vue'
import { keyboardFocus } from '../utils/__fixtures__/keyboard-focus'

const workflow: Workflow = { field: 'status', live: 'live', draft: 'draft' }

const baseProps = {
  showHistory: true,
  saving: false,
  canUndo: true,
  canRedo: true,
  canSave: true,
  canWrite: true,
  canDelete: true,
  canDuplicate: false,
  duplicating: false,
  deleting: false,
  formId: 'test-form',
  workflow,
  canPublish: true,
  published: false,
  publishBlocked: false,
  dirty: false,
  status: 'draft',
  deliveryEnabled: true,
  delivery: [],
  deliveryLoading: false,
  deliveryWait: null,
  locale: 'en',
  publicUrl: '',
}

type Viewport = 'desktop' | 'compact' | 'wrapping' | 'phone'

function stubMatchMedia(viewport: Viewport | boolean) {
  const width = viewport === true ? 'phone' : viewport === false ? 'desktop' : viewport
  const answers: Record<string, boolean> = {
    '(max-width: 640px)': width === 'phone',
    '(max-width: 1099px)': width !== 'desktop',
    '(max-width: 999px)': width === 'wrapping' || width === 'phone',
  }
  window.matchMedia = (media: string) => ({
    matches: answers[media] ?? false,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}

async function openCompactMenu(props: Record<string, unknown>) {
  stubMatchMedia('compact')
  const wrapper = await mountSuspended(RecordHeaderActions, {
    props: { ...baseProps, ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('keydown', { key: 'ArrowDown' })
  await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
  return { wrapper, items: Array.from(document.querySelectorAll<HTMLElement>('.ui-menu__item')) }
}

const menuIcons = () =>
  Array.from(document.querySelectorAll('.ui-menu__item'), (el) => el.querySelector('svg')?.getAttribute('data-icon'))

describe('RecordHeaderActions', () => {
  it('offers the page in the menu only while the last read of its delivery was answered', async () => {
    const delivery = [{ locale: 'en', state: 'live', path: '/about', staleFailed: false }]
    const online = { delivery, publicUrl: 'https://example.test/about' }
    const named = (items: HTMLElement[]) => items.filter((el) => el.textContent?.includes(en['editorStatus.openPage']))
    const answered = await openCompactMenu(online)
    expect(named(answered.items)).toHaveLength(1)
    answered.wrapper.unmount()
    document.body.innerHTML = ''

    const unread = await openCompactMenu({ ...online, deliveryFailure: new ApiError(500, 'refused', '') })
    expect(named(unread.items)).toHaveLength(0)
  })

  it('locks the deletion with its reason, in the row and in the menu', async () => {
    const deleteBlocked = 'This account does not see when this was last saved.'
    stubMatchMedia('desktop')
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, deleteBlocked },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const button = wrapper.find(`button[aria-label="${en['common.delete']}"]`)
    expect(button.attributes('disabled')).toBeDefined()
    await keyboardFocus(wrapper.get('.ui-disabled-hint[tabindex="0"]:has(.ui-button--icon-danger)'))
    await vi.waitFor(() => expect(document.querySelector('.ui-tooltip')?.textContent).toContain(deleteBlocked))

    stubMatchMedia(true)
    const phone = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, deleteBlocked },
      attachTo: document.body,
    })
    onTestFinished(() => phone.unmount())
    await nextTick()
    await phone.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const item = Array.from(document.querySelectorAll<HTMLElement>('.ui-menu__item')).find((el) =>
      el.textContent?.startsWith(en['common.delete']),
    )
    expect(item?.hasAttribute('data-disabled')).toBe(true)
    expect(item?.querySelector('.ui-menu__hint')?.textContent).toBe(deleteBlocked)
  })

  it.each([
    ['desktop', ['record-actions__status', 'record-actions__main']],
    ['wrapping', ['record-actions__main', 'record-actions__status']],
  ] as const)(
    'holds status and buttons in the document in the order a %s window shows them',
    async (viewport, order) => {
      stubMatchMedia(viewport)
      const wrapper = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
      onTestFinished(() => wrapper.unmount())
      await nextTick()

      const shown = Array.from(wrapper.get('.record-actions').element.children, (child) => child.className).filter(
        (name) => name === 'record-actions__status' || name === 'record-actions__main',
      )

      expect(shown).toEqual(order)
    },
  )

  it('shows every action inline on a desktop viewport, with the delivery lamp and its text label', async () => {
    stubMatchMedia(false)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find(`[aria-label="${en['revisions.open']}"]`).exists()).toBe(true)
    expect(wrapper.find(`[aria-label="${en['history.undo']}"]`).exists()).toBe(true)
    expect(wrapper.find(`[aria-label="${en['history.redo']}"]`).exists()).toBe(true)
    expect(wrapper.find(`[aria-label="${en['editor.moreActions']}"]`).exists()).toBe(false)

    expect(wrapper.text()).toContain(en['common.cancel'])
    const remove = wrapper.get(`button[aria-label="${en['common.delete']}"]`)
    expect(remove.text()).toBe('')
    expect(remove.classes()).toEqual(
      expect.arrayContaining(['ui-button--icon', 'ui-button--icon-md', 'ui-button--icon-danger']),
    )
    expect(wrapper.text()).toContain(en['common.save'])
    expect(wrapper.text()).toContain(en['common.publish'])

    const badges = wrapper.findAll('.editor-status-group .ui-badge')
    expect(badges.map((badge) => badge.text())).toEqual([en['editorStatus.word.draft']])
  })

  it('collapses history, undo, redo and the publish toggle into an overflow menu on a phone viewport', async () => {
    stubMatchMedia(true)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find(`[aria-label="${en['revisions.open']}"]`).exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${en['history.undo']}"]`).exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${en['history.redo']}"]`).exists()).toBe(false)
    expect(wrapper.findAll('button').some((el) => el.text() === en['common.publish'])).toBe(false)

    expect(wrapper.text()).toContain(en['common.cancel'])
    expect(wrapper.find(`button[aria-label="${en['common.delete']}"]`).exists()).toBe(false)
    expect(wrapper.text()).toContain(en['common.save'])

    const badges = wrapper.findAll('.editor-status-group .ui-badge')
    expect(badges.map((badge) => badge.text())).toEqual([en['editorStatus.word.draft']])
    expect(badges[0]?.attributes('aria-hidden')).toBeUndefined()

    const trigger = wrapper.find(`[aria-label="${en['editor.moreActions']}"]`)
    expect(trigger.exists()).toBe(true)
    await trigger.trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const items = Array.from(document.querySelectorAll('.ui-menu__item')).map((el) => el.textContent)
    expect(items).toEqual([
      en['common.publish'],
      en['revisions.open'],
      en['history.undo'],
      en['history.redo'],
      en['common.delete'],
    ])
    expect(menuIcons()).toEqual(['upload', 'history', 'undo', 'redo', 'trash'])
  })

  it('puts the menu after cancel and save on a phone, ahead of the status', async () => {
    stubMatchMedia(true)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    const main = wrapper.get('.record-actions__main')
    expect(main.findAll('button').map((el) => el.attributes('aria-label') ?? el.text())).toEqual([
      en['common.cancel'],
      en['common.save'],
      en['editor.moreActions'],
    ])
    expect(main.element.nextElementSibling).toBe(wrapper.get('.record-actions__status').element)
  })

  it('disables delete while the record saves', async () => {
    stubMatchMedia('desktop')
    const wide = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, saving: true },
      attachTo: document.body,
    })
    expect(wide.get(`button[aria-label="${en['common.delete']}"]`).attributes('disabled')).toBeDefined()
    wide.unmount()

    stubMatchMedia('phone')
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, saving: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const remove = Array.from(document.querySelectorAll('.ui-menu__item')).find(
      (el) => el.textContent === en['common.delete'],
    )
    expect(remove?.getAttribute('data-disabled') ?? remove?.getAttribute('aria-disabled')).not.toBeNull()
  })

  it('never marks the actions row itself as clipping overflow', async () => {
    stubMatchMedia(true)
    const wrapper = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.classes()).not.toContain('u-overflow-hidden')
    expect(wrapper.attributes('style') ?? '').not.toContain('overflow')
  })

  it('describes a blocked publish button by its reason and leaves an enabled one without a description', async () => {
    stubMatchMedia(false)
    const blocked = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, publishBlocked: true },
      attachTo: document.body,
    })
    onTestFinished(() => blocked.unmount())
    await nextTick()
    const publish = blocked.findAll('button').find((b) => b.text() === en['common.publish'])!
    expect(publish.attributes('disabled')).toBeDefined()
    const reason = document.getElementById(publish.attributes('aria-describedby')!)
    expect(reason?.textContent).toBe(en['editor.publishNeedsTranslation'])

    const open = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
    onTestFinished(() => open.unmount())
    await nextTick()
    expect(
      open
        .findAll('button')
        .find((b) => b.text() === en['common.publish'])!
        .attributes('aria-describedby'),
    ).toBeUndefined()
  })

  it('shows Publish and no Unpublish for a draft, and keeps Unpublish for a published record whose publish is blocked', async () => {
    stubMatchMedia(false)
    const buttonTexts = (wrapper: { findAll: (selector: string) => { text: () => string }[] }) =>
      wrapper.findAll('button').map((b) => b.text())
    const draft = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
    onTestFinished(() => draft.unmount())
    await nextTick()
    expect(buttonTexts(draft)).toContain(en['common.publish'])
    expect(buttonTexts(draft)).not.toContain(en['common.unpublish'])

    const live = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, published: true, publishBlocked: true },
      attachTo: document.body,
    })
    onTestFinished(() => live.unmount())
    await nextTick()
    expect(buttonTexts(live)).toContain(en['common.unpublish'])
    expect(buttonTexts(live)).not.toContain(en['common.publish'])
  })

  it('has one icon for withdrawing, on the button and in the menu, and another for undoing', async () => {
    stubMatchMedia(false)
    const wide = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, published: true },
      attachTo: document.body,
    })
    onTestFinished(() => wide.unmount())
    await nextTick()
    expect(
      wide
        .findAll('button')
        .find((b) => b.text() === en['common.unpublish'])
        ?.get('svg')
        .attributes('data-icon'),
    ).toBe('globe-off')

    stubMatchMedia(true)
    const phone = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, published: true },
      attachTo: document.body,
    })
    onTestFinished(() => phone.unmount())
    await nextTick()
    await phone.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const items = Array.from(document.querySelectorAll('.ui-menu__item'), (el) => el.textContent)
    expect(menuIcons()[items.indexOf(en['common.unpublish'])]).toBe('globe-off')
    expect(menuIcons()[items.indexOf(en['history.undo'])]).toBe('undo')
  })

  it('hides save, and its "no changes" hint, without the write verb', async () => {
    stubMatchMedia(false)
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, canWrite: false, canSave: false },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find('button[type="submit"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(en['editor.noChangesToSave'])
  })

  it('offers no undo or redo without the write verb, on a desktop viewport', async () => {
    stubMatchMedia(false)
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, canWrite: false, canSave: false },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find(`[aria-label="${en['history.undo']}"]`).exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${en['history.redo']}"]`).exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${en['revisions.open']}"]`).exists()).toBe(true)
  })

  it('shows the history entry directly on a phone when the menu would hold nothing else without the write verb', async () => {
    stubMatchMedia(true)
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, canWrite: false, canSave: false, canDelete: false, workflow: undefined },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find(`[aria-label="${en['editor.moreActions']}"]`).exists()).toBe(false)
    await wrapper.get(`[aria-label="${en['revisions.open']}"]`).trigger('click')
    expect(wrapper.emitted('history')).toEqual([[]])
  })

  it('offers duplicate inline on a desktop viewport only when allowed, and asks the page to duplicate', async () => {
    stubMatchMedia(false)
    const without = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
    expect(without.find(`[aria-label="${en['editor.duplicate']}"]`).exists()).toBe(false)
    without.unmount()

    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, canDuplicate: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const button = wrapper.get(`[aria-label="${en['editor.duplicate']}"]`)
    await button.trigger('click')
    expect(wrapper.emitted('duplicate')).toEqual([[]])
  })

  it('disables duplicate while the record saves', async () => {
    stubMatchMedia(false)
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, canDuplicate: true, saving: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    expect(wrapper.get(`[aria-label="${en['editor.duplicate']}"]`).attributes('disabled')).toBeDefined()
  })

  it('lists duplicate in the overflow menu on a phone viewport and asks the page to duplicate', async () => {
    stubMatchMedia(true)
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, canDuplicate: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const items = Array.from(document.querySelectorAll('.ui-menu__item'))
    expect(items.map((el) => el.textContent)).toEqual([
      en['common.publish'],
      en['revisions.open'],
      en['history.undo'],
      en['history.redo'],
      en['editor.duplicate'],
      en['common.delete'],
    ])
    items
      .find((el) => el.textContent === en['editor.duplicate'])!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(wrapper.emitted('duplicate')).toEqual([[]]))
  })

  it('turns save into creating the record again and takes delete and publish away from a record deleted meanwhile', async () => {
    stubMatchMedia(false)
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, gone: true, canRecreate: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    const button = (name: string) => wrapper.findAll('button').find((el) => el.text() === name)
    expect(button(en['common.save'])).toBeUndefined()
    expect(button(en['editor.conflictRecreate'])?.attributes('type')).toBe('submit')
    expect(wrapper.get(`button[aria-label="${en['common.delete']}"]`).attributes('disabled')).toBeDefined()
    expect(button(en['common.publish'])?.attributes('disabled')).toBeDefined()
  })

  describe('between phone and wide desktop', () => {
    it('moves history, duplicate, cancel and delete into the menu, with a rule above delete', async () => {
      const { wrapper, items } = await openCompactMenu({ canDuplicate: true })
      expect(items.map((el) => el.textContent)).toEqual([
        en['revisions.open'],
        en['editor.duplicate'],
        en['common.cancel'],
        en['common.delete'],
      ])
      expect(menuIcons()).toEqual(['history', 'copy', 'x', 'trash'])
      expect(document.querySelectorAll('.ui-menu__sep')).toHaveLength(1)
      expect(document.querySelector('.ui-menu__sep')?.nextElementSibling?.textContent).toBe(en['common.delete'])
      items
        .find((el) => el.textContent === en['common.cancel'])!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await vi.waitFor(() => expect(wrapper.emitted('cancel')).toEqual([[]]))
    })

    it('leads the row with the icon menu, ahead of undo and redo, and leaves only save and publish as buttons', async () => {
      stubMatchMedia('compact')
      const wrapper = await mountSuspended(RecordHeaderActions, { props: baseProps, attachTo: document.body })
      onTestFinished(() => wrapper.unmount())
      await nextTick()

      const more = wrapper.get('.record-actions__more')
      expect(more.text()).toBe('')
      expect(more.attributes('aria-label')).toBe(en['editor.moreActions'])
      expect(wrapper.get('.record-actions').element.querySelector('button')).toBe(more.element)
      const labels = wrapper
        .get('.record-actions__main')
        .findAll('button')
        .map((el) => el.attributes('aria-label') ?? el.text())
      expect(labels).toEqual([en['common.save'], en['common.publish']])
    })

    it('asks the page to delete from the menu', async () => {
      const { wrapper, items } = await openCompactMenu({})
      items
        .find((el) => el.textContent === en['common.delete'])!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await vi.waitFor(() => expect(wrapper.emitted('delete')).toEqual([[]]))
    })

    it.each([
      ['gone', { gone: true }],
      ['saving', { saving: true }],
    ])('disables delete in the menu while the record is %s', async (_state, props) => {
      const { items } = await openCompactMenu(props)
      const remove = items.find((el) => el.textContent === en['common.delete'])
      expect(remove?.getAttribute('data-disabled') ?? remove?.getAttribute('aria-disabled')).not.toBeNull()
    })
  })

  it.each([
    ['duplicating', { duplicating: true }],
    ['deleting', { deleting: true }],
  ])('marks the menu button busy while the record is %s', async (_state, props) => {
    stubMatchMedia('compact')
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, ...props },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const trigger = wrapper.get(`[aria-label="${en['editor.moreActions']}"]`)
    expect(trigger.attributes('aria-busy')).toBe('true')
    expect(trigger.text()).toBe('')
  })

  it.each<[Viewport, Record<string, unknown>]>([
    ['compact', { duplicating: true }],
    ['compact', { deleting: true }],
    ['phone', { deleting: true }],
    ['phone', { stepping: 'publish' as const }],
  ])('keeps the menu closed at %s width while the record is busy: %o', async (width, props) => {
    stubMatchMedia(width)
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, ...props },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const more = wrapper.get(`[aria-label="${en['editor.moreActions']}"]`)

    expect(more.attributes('aria-disabled')).toBe('true')
    await more.trigger('click')
    more.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await nextTick()
    expect(more.attributes('aria-expanded')).toBe('false')
  })

  it('keeps Cancel inline and shows no menu when Cancel would be its only entry', async () => {
    stubMatchMedia('compact')
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, showHistory: false, canDuplicate: false, canDelete: false },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    expect(wrapper.find(`[aria-label="${en['editor.moreActions']}"]`).exists()).toBe(false)
    expect(wrapper.findAll('button').some((b) => b.text() === en['common.cancel'])).toBe(true)
  })

  it('shows no separator before undo and redo when no action stands before them', async () => {
    stubMatchMedia('desktop')
    const wrapper = await mountSuspended(RecordHeaderActions, {
      props: { ...baseProps, showHistory: false, canDelete: false },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    expect(wrapper.findAll('.record-actions__sep')).toHaveLength(1)
  })

  describe('with the steps of a workflow', () => {
    const view = (name: string, label: string, to: string, extra: Partial<TransitionView> = {}): TransitionView => ({
      transition: { name, from: ['draft'], to, comment: 'none', run: { method: 'POST', path: '/x' } },
      label,
      available: true,
      reason: '',
      ...extra,
    })
    const steps = [view('publish', 'Publish', 'live'), view('finish', 'Mark as finished', 'finished')]

    it('replaces the publish button by the main step and keeps the other steps in a menu', async () => {
      stubMatchMedia(false)
      const wrapper = await mountSuspended(RecordHeaderActions, {
        props: { ...baseProps, transitions: steps },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      await nextTick()

      const buttons = wrapper.findAll('.record-transitions button')
      expect(buttons[0]?.text()).toBe('Publish')
      expect(wrapper.findAll('button').filter((el) => el.text() === en['common.publish'])).toHaveLength(1)
      const triggers = wrapper.findAll(`[aria-label="${en['editor.moreActions']}"]`)
      expect(triggers).toHaveLength(1)
      expect(triggers[0]?.text()).toBe(en['editor.moreShort'])
      await triggers[0]?.trigger('keydown', { key: 'ArrowDown' })
      await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
      expect(Array.from(document.querySelectorAll('.ui-menu__item')).map((el) => el.textContent)).toEqual([
        'Mark as finished',
      ])
    })

    it('makes the main forward step of every state the primary button, and the step that takes an entry offline a secondary one', async () => {
      stubMatchMedia(false)
      const mainOf = async (views: TransitionView[]) => {
        const wrapper = await mountSuspended(RecordHeaderActions, {
          props: { ...baseProps, workflow: { field: 'status', live: 'live', draft: 'draft' }, transitions: views },
          attachTo: document.body,
        })
        onTestFinished(() => wrapper.unmount())
        await nextTick()
        return wrapper.get('.record-transitions button').classes()
      }
      expect(await mainOf([view('submit', 'Submit', 'review')])).toContain('ui-button--primary')
      expect(await mainOf([view('publish', 'Publish', 'live')])).toContain('ui-button--primary')
      const unpublish = view('unpublish', 'Take offline', 'draft')
      unpublish.transition.from = ['live']
      expect(await mainOf([unpublish])).toContain('ui-button--secondary')
    })

    it('folds the other actions and the steps into the one menu on a narrow screen', async () => {
      stubMatchMedia('compact')
      const wrapper = await mountSuspended(RecordHeaderActions, {
        props: { ...baseProps, transitions: steps },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      await nextTick()

      const triggers = wrapper.findAll(`[aria-label="${en['editor.moreActions']}"]`)
      expect(triggers).toHaveLength(1)
      await triggers[0]?.trigger('keydown', { key: 'ArrowDown' })
      await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
      const items = Array.from(document.querySelectorAll('.ui-menu__item')).map((el) => el.textContent)
      expect(items).toContain(en['revisions.open'])
      expect(items).toContain('Mark as finished')
    })

    it('emits the name of the step that was chosen', async () => {
      stubMatchMedia(false)
      const wrapper = await mountSuspended(RecordHeaderActions, {
        props: { ...baseProps, transitions: steps },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      await nextTick()

      await wrapper.get('.record-transitions button').trigger('click')
      expect(wrapper.emitted('transition')).toEqual([['publish']])
      expect(wrapper.emitted('publish')).toBeUndefined()
    })

    it('disables a blocked step and names the reason for assistive technology', async () => {
      stubMatchMedia(false)
      const blocked = [
        view('publish', 'Publish', 'live', { available: false, reason: 'Another person has to do this step.' }),
      ]
      const wrapper = await mountSuspended(RecordHeaderActions, {
        props: { ...baseProps, transitions: blocked },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      await nextTick()

      const button = wrapper.get('.record-transitions button')
      expect(button.attributes('disabled')).toBeDefined()
      const reasonId = button.attributes('aria-describedby')
      expect(reasonId).toBeTruthy()
      expect(wrapper.get(`#${reasonId}`).text()).toBe('Another person has to do this step.')
    })

    it('offers the steps and the planning in the menu on a phone', async () => {
      stubMatchMedia(true)
      const planned = [
        {
          ...view('publish', 'Publish', 'live'),
          transition: {
            name: 'publish',
            from: ['draft'],
            to: 'live',
            comment: 'none' as const,
            run: { method: 'POST' as const, path: '/x' },
            schedule: { method: 'PUT' as const, path: '/y' },
          },
        },
      ]
      const wrapper = await mountSuspended(RecordHeaderActions, {
        props: { ...baseProps, transitions: planned },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      await nextTick()

      await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('click')
      await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
      const items = Array.from(document.querySelectorAll<HTMLElement>('.ui-menu__item'))
      expect(items.map((el) => el.textContent)).toContain('Publish')
      expect(items.map((el) => el.textContent)).toContain('Schedule: Publish…')
      expect(menuIcons()[items.findIndex((el) => el.textContent === 'Schedule: Publish…')]).toBe('calendar')
      items.find((el) => el.textContent === 'Publish')?.click()
      await nextTick()
      expect(wrapper.emitted('transition')).toEqual([['publish']])
    })

    it('writes the reason under a blocked step in the menu on a phone', async () => {
      stubMatchMedia(true)
      const blocked = [
        view('publish', 'Publish', 'live', { available: false, reason: 'Another person has to do this step.' }),
      ]
      const wrapper = await mountSuspended(RecordHeaderActions, {
        props: { ...baseProps, transitions: blocked },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      await nextTick()

      await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('click')
      await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
      const item = Array.from(document.querySelectorAll<HTMLElement>('.ui-menu__item')).find((el) =>
        el.textContent?.startsWith('Publish'),
      )
      expect(item?.getAttribute('data-disabled')).not.toBeNull()
      expect(item?.querySelector('.ui-menu__hint')?.textContent).toBe('Another person has to do this step.')
    })

    it('writes a reason that locks several entries of the menu once, under the first of them', async () => {
      stubMatchMedia(true)
      const reason = 'This account does not see when this was last saved.'
      const blocked = [
        view('publish', 'Publish', 'live', { available: false, reason }),
        view('reject', 'Reject', 'rejected', { available: false, reason }),
      ]
      const wrapper = await mountSuspended(RecordHeaderActions, {
        props: { ...baseProps, transitions: blocked, deleteBlocked: reason },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      await nextTick()

      await wrapper.get(`[aria-label="${en['editor.moreActions']}"]`).trigger('click')
      await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
      const locked = Array.from(document.querySelectorAll<HTMLElement>('.ui-menu__item')).filter((el) =>
        /^(Publish|Reject|Delete)/.test(el.textContent ?? ''),
      )
      expect(
        locked.map((el) => [
          el.querySelector('.ui-menu__label')?.firstChild?.textContent,
          el.hasAttribute('data-disabled'),
          el.querySelector('.ui-menu__hint')?.textContent,
        ]),
      ).toEqual([
        ['Publish', true, reason],
        ['Reject', true, undefined],
        [en['common.delete'], true, undefined],
      ])
    })
  })
})
